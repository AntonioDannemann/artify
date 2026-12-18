import "server-only";
import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";

export const Identification = z.object({
  found: z.boolean().describe("true only if a specific, nameable landmark or artwork is the main subject"),
  kind: z.enum(["landmark", "artwork"]).nullable(),
  name: z.string().nullable().describe("Common English name, e.g. 'Eiffel Tower', 'The Starry Night'"),
  wikipediaTitle: z
    .string()
    .nullable()
    .describe("Exact title of the English Wikipedia article about it, e.g. 'Sagrada Família'"),
  confidence: z.number().describe("0 to 1: how sure you are that this exact landmark or artwork is shown"),
  city: z.string().nullable(),
  country: z.string().nullable(),
  creator: z.string().nullable().describe("Architect or artist, if known"),
  reason: z.string().describe("One short sentence a visitor would find helpful, e.g. what gave it away"),
});
export type Identification = z.infer<typeof Identification>;

export interface Hints {
  lat?: number | null;
  lng?: number | null;
  /** Sights near the photo's location, closest first. */
  nearby?: { name: string; kind: string; distanceKm: number }[];
}

const SYSTEM = `You identify landmarks and artworks in photos taken by visitors with a phone.

Landmarks are buildings, monuments, bridges, towers, ruins, squares, parks and natural wonders. Artworks are paintings, sculptures, statues, murals, frescoes and similar works, including ones photographed on a museum wall at an angle, in poor light or partly blocked by people.

Name the single main subject. Be specific: "St. Vitus Cathedral", not "a Gothic cathedral". If the photo shows a generic or unidentifiable scene, set found to false rather than guessing; a wrong answer is worse than none. Use the location hints when given: a match with a nearby sight is very likely, but trust what you see over the hints.`;

let client: Anthropic | null = null;

/**
 * True when the Anthropic SDK can find credentials: an API key or token in the environment
 * (servers), or a local `ant auth login` sign-in (development machines).
 */
export function recognitionAvailable(): boolean {
  if (process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN || process.env.ANTHROPIC_PROFILE) return true;
  const dir = process.env.ANTHROPIC_CONFIG_DIR ?? path.join(os.homedir(), ".config", "anthropic");
  return existsSync(path.join(dir, "credentials"));
}

/** Ask Claude what landmark or artwork a JPEG shows. Returns null when nothing is recognised. */
export async function identifyPhoto(jpeg: Buffer, hints: Hints = {}): Promise<Identification | null> {
  client ??= new Anthropic();

  const lines: string[] = [];
  if (hints.lat != null && hints.lng != null) {
    lines.push(`The photo was taken near latitude ${hints.lat.toFixed(4)}, longitude ${hints.lng.toFixed(4)}.`);
  }
  if (hints.nearby?.length) {
    lines.push(
      "Known sights near there:",
      ...hints.nearby.map((s) => `- ${s.name} (${s.kind}, ${s.distanceKm.toFixed(1)} km)`),
    );
  }
  lines.push("What landmark or artwork is this?");

  const response = await client.beta.messages.parse({
    model: "claude-opus-5-5",
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    // A visitor is waiting on this screen; recognition rarely needs deep reasoning.
    output_config: { effort: "low", format: betaZodOutputFormat(Identification) },
    system: SYSTEM,
    messages: [
      {
        role: "user",
        content: [
          { type: "image", source: { type: "base64", media_type: "image/jpeg", data: jpeg.toString("base64") } },
          { type: "text", text: lines.join("\n") },
        ],
      },
    ],
  });

  if (response.stop_reason === "refusal") return null;
  const result = response.parsed_output;
  if (!result || !result.found || !result.name) return null;
  return result;
}
