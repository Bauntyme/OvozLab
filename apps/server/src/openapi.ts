export function buildOpenApiSpec(baseUrl: string) {
  return {
    openapi: "3.1.0",
    info: {
      title: "OvozLab — O'zbekcha Neural TTS API",
      version: "1.0.0",
      description:
        "Tiniq o'zbekcha matnni nutqqa aylantirish (qiz bola va o'g'il bola ovozlar, ko'p ovozli dialog, Lotin/Kirill va sonlar normalizatsiyasi). ChatGPT Custom GPT Actions va OpenAI API bilan to'liq mos.",
    },
    servers: [{ url: baseUrl }],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: "http",
          scheme: "bearer",
          description: "OvozLab API kalit (ovz_live_...) yoki OAuth Bearer token",
        },
      },
    },
    security: [{ bearerAuth: [] }],
    paths: {
      "/api/v1/voices": {
        get: {
          operationId: "listVoices",
          summary: "Mavjud o'zbekcha ovozlar ro'yxati (qiz bola / o'g'il bola)",
          parameters: [
            {
              name: "gender",
              in: "query",
              schema: { type: "string", enum: ["female", "male"] },
              description: "female = qiz bola/ayol, male = o'g'il bola/erkak",
            },
            {
              name: "catalog",
              in: "query",
              schema: { type: "string", enum: ["gapiring_uz", "navoiy_uz", "kittentts", "elevenlabs"] },
              description: "gapiring_uz = o'zbekcha 24/7 CPU diktor, navoiy_uz = o'zbekcha GPU, kittentts = EN/RU/TR/AR/FR/IT/NL",
            },
          ],
          responses: { "200": { description: "Ovozlar ro'yxati" } },
        },
      },
      "/api/v1/normalize": {
        post: {
          operationId: "normalizeUzbekText",
          summary: "Murakkab o'zbekcha matnni normalizatsiya va chunk rejasini oldindan ko'rish",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["text"],
                  properties: {
                    text: { type: "string" },
                    scriptMode: { type: "string", enum: ["auto", "latin", "cyrillic"] },
                  },
                },
              },
            },
          },
          responses: { "200": { description: "Normalizatsiya natijasi" } },
        },
      },
      "/api/v1/tts": {
        post: {
          operationId: "synthesizeSpeech",
          summary: "O'zbekcha matnni tiniq audio faylga aylantirish",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["text"],
                  properties: {
                    text: { type: "string", description: "O'zbekcha (lotin yoki kirill) matn. [xursand], [pichirlab], [pauza: 0.8s] teglar qo'llab-quvvatlanadi." },
                    voiceId: { type: "string", default: "gp-m1-news", description: "Gapiring v2 (o'zbekcha 24/7): gp-m1-news, gp-m1-book, gp-m1-article, gp-f1-news. Navoiy GPU: hf-nilufar, hf-davron. KittenTTS 2 (EN/RU/TR/AR/FR/IT/NL): kt-bella, kt-ru, kt-tr-news, kt-ar, kt-fr, kt-it, kt-nl-weather." },
                    provider: { type: "string", enum: ["auto", "gapiring", "hf_space", "kittentts", "elevenlabs"], default: "auto", description: "Ovoz katalogiga qarab avtomatik tanlanadi: gapiring (o'zbekcha 24/7 CPU), hf_space (Navoiy GPU), kittentts (boshqa tillar)." },
                    model: { type: "string", description: "ElevenLabs uchun: eleven_v4, eleven_v4_turbo, eleven_v3, eleven_flash_v2_5" },
                    emotion: { type: "string", enum: ["neutral", "warm", "happy", "calm", "sad", "serious", "whisper", "excited", "surprised"] },
                    speed: { type: "number", minimum: 0.7, maximum: 1.3, default: 1.0 },
                    format: { type: "string", enum: ["mp3", "wav", "ogg"], default: "mp3" },
                  },
                },
              },
            },
          },
          responses: { "200": { description: "Yaratilgan audio havolasi va metadata" } },
        },
      },
      "/api/v1/dialogue": {
        post: {
          operationId: "synthesizeDialogue",
          summary: "Ko'p ovozli dialog yoki podkastni bitta audio faylga aylantirish",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["lines"],
                  properties: {
                    lines: {
                      type: "array",
                      items: {
                        type: "object",
                        required: ["voiceId", "text"],
                        properties: {
                          speaker: { type: "string" },
                          voiceId: { type: "string" },
                          text: { type: "string" },
                          emotion: { type: "string" },
                          pauseAfterMs: { type: "integer", minimum: 100, maximum: 3000 },
                        },
                      },
                    },
                    format: { type: "string", enum: ["mp3", "wav", "ogg"], default: "mp3" },
                  },
                },
              },
            },
          },
          responses: { "200": { description: "Dialog audio havolasi" } },
        },
      },
      "/api/v1/history": {
        get: {
          operationId: "listGenerations",
          summary: "Oxirgi yaratilgan audiolar tarixi",
          responses: { "200": { description: "Audiolar ro'yxati" } },
        },
      },
    },
  };
}
