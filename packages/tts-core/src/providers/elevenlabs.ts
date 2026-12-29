import { ELEVENLABS_UZBEK_MODELS, type ProviderConfig, type VoiceInfo } from "../types.js";

export interface ElevenLabsSynthesizeOptions {
  text: string;
  voiceId: string;
  model?: string;
  stability?: number;
  similarityBoost?: number;
  speed?: number;
  config: ProviderConfig;
}

export function validateElevenLabsModelForUzbek(model?: string): string {
  const chosen = (model || "eleven_v4").trim();
  if (chosen === "eleven_multilingual_v2" || chosen === "multilingual_v2") {
    throw new Error(
      "eleven_multilingual_v2 o\u2018zbek tilini qo\u2018llamaydi. eleven_v4, eleven_v4_turbo, eleven_v3 yoki eleven_flash_v2_5 tanlang."
    );
  }
  if (!ELEVENLABS_UZBEK_MODELS.includes(chosen as (typeof ELEVENLABS_UZBEK_MODELS)[number])) {
    throw new Error(
      `Noto\u2018g\u2018ri ElevenLabs modeli: ${chosen}. Ruxsat etilgan: ${ELEVENLABS_UZBEK_MODELS.join(", ")}`
    );
  }
  return chosen;
}

export async function synthesizeWithElevenLabs(
  options: ElevenLabsSynthesizeOptions
): Promise<Buffer> {
  const apiKey = options.config.elevenLabsApiKey?.trim();
  if (!apiKey) {
    throw new Error("ELEVENLABS_API_KEY sozlanmagan.");
  }
  const modelId = validateElevenLabsModelForUzbek(options.model);

  const res = await fetch(
    `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(options.voiceId)}`,
    {
      method: "POST",
      headers: {
        Accept: "audio/mpeg",
        "Content-Type": "application/json",
        "xi-api-key": apiKey,
      },
      body: JSON.stringify({
        text: options.text,
        model_id: modelId,
        language_code: "uz",
        voice_settings: {
          stability: options.stability ?? 0.5,
          similarity_boost: options.similarityBoost ?? 0.75,
          speed: Math.max(0.7, Math.min(1.2, options.speed ?? 1.0)),
        },
      }),
    }
  );

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`ElevenLabs API xatosi (${res.status}): ${errText.slice(0, 300)}`);
  }

  return Buffer.from(await res.arrayBuffer());
}

export async function fetchElevenLabsVoices(apiKey: string): Promise<VoiceInfo[]> {
  const res = await fetch("https://api.elevenlabs.io/v1/voices", {
    headers: { "xi-api-key": apiKey },
  });
  if (!res.ok) return [];
  const data = (await res.json()) as {
    voices?: Array<{
      voice_id: string;
      name: string;
      labels?: Record<string, string>;
      preview_url?: string;
      category?: string;
      description?: string;
    }>;
  };

  return (data.voices ?? []).map((v) => {
    const genderRaw = (v.labels?.gender || "").toLowerCase();
    const gender = genderRaw === "female" ? "female" : "male";
    return {
      id: `el-${v.voice_id}`,
      provider: "elevenlabs" as const,
      providerVoiceId: v.voice_id,
      name: `${v.name} (ElevenLabs)`,
      gender,
      ageLabelUz: gender === "female" ? "Qiz bola / Ayol" : "Yigit / Erkak",
      styleLabelUz: v.labels?.use_case || "Rasmiy ElevenLabs",
      descriptionUz: v.description || "ElevenLabs rasmiy API ovozi (o\u2018zbekcha eleven_v4/v3).",
      languages: ["uz", "en", "ru"],
      supportsEmotions: true,
      isCloned: v.category === "cloned",
      previewUrl: v.preview_url,
    };
  });
}
