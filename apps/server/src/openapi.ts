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
              schema: { type: "string", enum: ["gapiring_uz", "navoiy_uz", "elevenlabs"] },
              description: "gapiring_uz = o'zbekcha 24/7 CPU diktor, navoiy_uz = o'zbekcha GPU",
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
                    voiceId: { type: "string", default: "gp-m1-news", description: "ID, ovoz ismi yoki katalog aliasi. Gapiring v2 (24/7 CPU): gp-m1-news (Akmal), gp-m1-book (Temur), gp-m1-article (Javohir), gp-f1-news (Laylo), 'gapiring', 'gapiring-female'. Navoiy GPU: hf-nilufar (Nilufar), hf-sevara (Sevara), hf-davron (Davron), hf-umid (Umid), 'navoiy', 'navoiy-male'." },
                    provider: { type: "string", enum: ["auto", "gapiring", "hf_space", "elevenlabs"], default: "auto", description: "Tavsiya: 'auto' — ovoz katalogiga qarab qat'iy o'z dvigateli tanlanadi: gapiring (24/7 CPU), hf_space (Navoiy GPU)." },
                    model: { type: "string", description: "ElevenLabs uchun: eleven_v4, eleven_v4_turbo, eleven_v3, eleven_flash_v2_5" },
                    emotion: { type: "string", description: "Drama: drama, suspense, heartbroken, heroic, monologue, romantic, storyteller, fearful, sceptical. Asosiy: warm, happy, calm, serious, empathetic, persuasive, excited, whisper, neutral. Jonli: laughs, joking, curious, grateful, surprised, worried, sad, tired, confused, hurried, irritated, angry, elderly. O'zbekcha nomlar ham qabul qilinadi ('dramalik', 'kino', 'tragik')." },
                    naturalPauses: { type: "boolean", default: false },
                    normalizeStyle: { type: "string", enum: ["literary", "conversational"], default: "literary" },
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
          summary: "Ko'p ovozli (shu jumladan aralash Gapiring + Navoiy) dialog yoki podkastni bitta audio faylga aylantirish",
          description: "Har bir qator qat'iy o'z voiceId katalogidagi dvigatelda sintez qilinadi. Masalan, 1-qator 'hf-umid' (Navoiy GPU), 2-qator 'gp-f1-news' yoki 'gapiring-female' (Gapiring v2 CPU).",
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
                          voiceId: { type: "string", description: "ID, ovoz ismi ('Umid', 'Nilufar', 'Laylo', 'Akmal') yoki katalog aliasi ('gapiring-female', 'navoiy-male')." },
                          provider: { type: "string", enum: ["auto", "gapiring", "hf_space", "elevenlabs"], description: "Odatda 'auto' (voiceId bo'yicha avtomatik tanlanadi)." },
                          text: { type: "string" },
                          emotion: { type: "string" },
                          pauseAfterMs: { type: "integer", minimum: 100, maximum: 3000 },
                        },
                      },
                    },
                    provider: { type: "string", enum: ["auto", "gapiring", "hf_space", "elevenlabs"], default: "auto" },
                    format: { type: "string", enum: ["mp3", "wav", "ogg"], default: "mp3" },
                  },
                },
              },
            },
          },
          responses: { "200": { description: "Dialog audio havolasi, providersUsed va lineDetails" } },
        },
      },
      "/api/v1/emotions": {
        get: {
          operationId: "listEmotions",
          summary: "31 ta hissiyot, drama/kino rejimlari va native teglar ro'yxati",
          responses: { "200": { description: "Hissiyotlar katalogi" } },
        },
      },
      "/api/v1/tts/stream": {
        post: {
          operationId: "synthesizeSpeechStream",
          summary: "O'zbekcha matndan to'g'ridan-to'g'ri audio fayl (binary stream) qaytarish",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["text"],
                  properties: {
                    text: { type: "string" },
                    voiceId: { type: "string", default: "gp-m1-news" },
                    emotion: { type: "string" },
                    format: { type: "string", enum: ["mp3", "wav", "ogg"], default: "mp3" },
                  },
                },
              },
            },
          },
          responses: { "200": { description: "Audio binary stream" } },
        },
      },
      "/api/v1/status/fast": {
        get: {
          operationId: "fastStatus",
          summary: "Gapiring (remote/local) va Navoiy GPU tezkor holati",
          responses: { "200": { description: "Holat JSON" } },
        },
      },
      "/api/v1/memes/timeline": {
        post: {
          operationId: "buildMemeTimeline",
          summary: "Ko'p mem va nutqni aniq taym-kodlar bo'yicha bitta 00:00 sinxron MP3 trekka birlashtirish",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["events"],
                  properties: {
                    events: {
                      type: "array",
                      items: {
                        type: "object",
                        required: ["startSec"],
                        properties: {
                          startSec: { type: "number" },
                          type: { type: "string", enum: ["meme", "speech"], default: "meme" },
                          query: { type: "string" },
                          text: { type: "string" },
                          maxDurationSec: { type: "number" },
                        },
                      },
                    },
                    totalDurationSec: { type: "number" },
                    format: { type: "string", enum: ["mp3", "wav", "ogg"], default: "mp3" },
                  },
                },
              },
            },
          },
          responses: { "200": { description: "00:00 dan sinxron bitta MP3 havolasi" } },
        },
      },
      "/api/v1/history": {
        get: {
          operationId: "listGenerations",
          summary: "Oxirgi yaratilgan audiolar tarixi",
          responses: { "200": { description: "Audiolar ro'yxati" } },
        },
      },
      "/api/v1/memes": {
        get: {
          operationId: "searchMemes",
          summary: "OvozLab Memlar katalogidan ovozli memlarni qidirish va ko'rish",
          parameters: [
            { name: "q", in: "query", schema: { type: "string" } },
            { name: "region", in: "query", schema: { type: "string", enum: ["ovozlab", "us", "ru", "all", "tr", "uk"], default: "ovozlab" } },
            { name: "mood", in: "query", schema: { type: "string" } },
            { name: "page", in: "query", schema: { type: "integer", default: 1 } },
          ],
          responses: { "200": { description: "Memlar ro'yxati" } },
        },
      },
      "/api/v1/memes/suggest": {
        post: {
          operationId: "suggestMemesForText",
          summary: "Matn mazmuniga qarab mos mem joylarini tavsiya qilish",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["text"],
                  properties: {
                    text: { type: "string" },
                    maxMemes: { type: "integer", default: 3 },
                    region: { type: "string", default: "us" },
                  },
                },
              },
            },
          },
          responses: { "200": { description: "Tavsiya etilgan memlar" } },
        },
      },
      "/api/v1/tts/memes": {
        post: {
          operationId: "synthesizeWithMemes",
          summary: "O'zbekcha ovoz + Memlar katalogi ovozlarini bitta tiniq audio faylga birlashtirish",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    text: { type: "string" },
                    voiceId: { type: "string", default: "gp-m1-news" },
                    emotion: { type: "string" },
                    autoPlace: { type: "boolean", default: false },
                    maxMemes: { type: "integer", default: 3 },
                    maxMemeSec: { type: "number", description: "Berilmasa mem to'liq olinadi (60s gacha)." },
                    format: { type: "string", enum: ["mp3", "wav", "ogg"], default: "mp3" },
                  },
                },
              },
            },
          },
          responses: { "200": { description: "Aralash audio havolasi va usedMemes" } },
        },
      },
    },
  };
}
