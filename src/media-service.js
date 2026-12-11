import { createSharedCache, paceUpstreamRequest, refreshShared } from "./shared-cache.js";

// Each free leaderboard has one headline metric used to rank it. ELO is only
// comparable inside one leaderboard; AA-WER is an error rate, so lower wins.
const ELO_METRIC = { key: "elo", label: "ELO", higherIsBetter: true };

const MEDIA_ENDPOINTS = [
  {
    id: "text-to-image",
    label: "Text to Image",
    modality: "Image",
    metric: ELO_METRIC,
  },
  {
    id: "image-editing",
    label: "Image Editing",
    modality: "Image",
    metric: ELO_METRIC,
  },
  {
    id: "text-to-speech",
    label: "Text to Speech",
    modality: "Speech",
    metric: ELO_METRIC,
  },
  {
    id: "speech-to-speech",
    label: "Speech to Speech",
    modality: "Speech",
    metric: { key: "bba_score", label: "Big Bench Audio", higherIsBetter: true },
  },
  {
    id: "speech-to-text",
    label: "Speech to Text",
    modality: "Speech",
    metric: { key: "aa_wer_index", label: "AA-WER", higherIsBetter: false },
  },
  {
    id: "text-to-video",
    label: "Text to Video",
    modality: "Video",
    metric: ELO_METRIC,
  },
  {
    id: "image-to-video",
    label: "Image to Video",
    modality: "Video",
    metric: ELO_METRIC,
  },
  {
    id: "text-to-video-audio",
    label: "Text to Video with Audio",
    modality: "Video",
    metric: ELO_METRIC,
  },
  {
    id: "image-to-video-audio",
    label: "Image to Video with Audio",
    modality: "Video",
    metric: ELO_METRIC,
  },
  {
    id: "music/instrumental",
    label: "Music: Instrumental",
    modality: "Music",
    metric: ELO_METRIC,
  },
  {
    id: "music/with-vocals",
    label: "Music: With Vocals",
    modality: "Music",
    metric: ELO_METRIC,
  },
];

const UPSTREAM_BASE_URL = "https://artificialanalysis.ai/api/v2/media";
const SHARED_CACHE_KEY = "media";

const sharedCache = createSharedCache({ key: SHARED_CACHE_KEY, label: "Media" });

function buildEndpointUrl(endpoint) {
  return `${UPSTREAM_BASE_URL}/${endpoint.id}/models/free`;
}

function optionalNumber(value) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function normalizeMediaEntry(endpoint, entry, rank) {
  return {
    id: entry.id,
    name: entry.name,
    slug: entry.slug ?? null,
    endpointId: endpoint.id,
    endpointLabel: endpoint.label,
    modality: endpoint.modality,
    creatorId: entry.model_creator?.id || "",
    creator: entry.model_creator?.name || "Unknown",
    score: optionalNumber(entry[endpoint.metric.key]),
    scoreMetric: endpoint.metric.label,
    higherIsBetter: endpoint.metric.higherIsBetter,
    elo: optionalNumber(entry.elo),
    ci95: optionalNumber(entry.ci_95),
    fdbScore: optionalNumber(entry.fdb_score),
    tauVoiceScore: optionalNumber(entry.tau_voice_score),
    rank,
  };
}

// The free endpoints send no rank, so rank each leaderboard by its headline metric.
function rankEntries(endpoint, entries) {
  const { key, higherIsBetter } = endpoint.metric;
  const sign = higherIsBetter ? -1 : 1;
  const value = (entry) => optionalNumber(entry[key]);

  return [...entries]
    .sort((left, right) => {
      const a = value(left);
      const b = value(right);
      if (a === null) return b === null ? 0 : 1;
      if (b === null) return -1;
      return sign * (a - b);
    })
    .map((entry, index) => normalizeMediaEntry(endpoint, entry, value(entry) === null ? null : index + 1));
}

async function fetchUpstreamEndpoint(endpoint, env, usage) {
  await paceUpstreamRequest(env);

  usage.requests += 1;
  const response = await fetch(buildEndpointUrl(endpoint), {
    headers: {
      "x-api-key": env.API_KEY_AA,
      Accept: "application/json",
    },
  });

  if (!response.ok) {
    throw new Error(`Artificial Analysis upstream error ${response.status} for ${endpoint.id}`);
  }

  return response.json();
}

async function fetchMediaPayload(env, usage) {
  const responses = [];

  for (const endpoint of MEDIA_ENDPOINTS) {
    responses.push({
      endpoint,
      payload: await fetchUpstreamEndpoint(endpoint, env, usage),
    });
  }

  const entries = responses.flatMap(({ endpoint, payload }) =>
    rankEntries(endpoint, payload.data || []),
  );

  return {
    apiStatus: 200,
    apiTier: responses[0]?.payload.tier ?? null,
    refreshedAt: new Date().toISOString(),
    endpoints: responses.map(({ endpoint, payload }) => ({
      id: endpoint.id,
      label: endpoint.label,
      modality: endpoint.modality,
      scoreMetric: endpoint.metric.label,
      higherIsBetter: endpoint.metric.higherIsBetter,
      count: Array.isArray(payload.data) ? payload.data.length : 0,
    })),
    entries,
  };
}

export function getMediaApiResponse(request, env, ctx) {
  return sharedCache.respond(request, env, ctx);
}

export function refreshMedia(env) {
  return refreshShared(env, {
    key: SHARED_CACHE_KEY,
    cost: MEDIA_ENDPOINTS.length,
    fetchPayload: fetchMediaPayload,
  });
}
