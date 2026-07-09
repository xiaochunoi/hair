import Anthropic from "@anthropic-ai/sdk";
import type { ReportTemplate } from "@/lib/templates/report-template";

type RenderedPrompt = {
  system: string;
  user: string;
};

export async function generateReportSvg(prompt: RenderedPrompt, template: ReportTemplate) {
  if (!process.env.ANTHROPIC_API_KEY && process.env.REPORT_GENERATION_PROVIDER !== "anthropic") {
    return null;
  }

  const client = new Anthropic();
  const response = await client.messages.create({
    model: process.env.ANTHROPIC_MODEL ?? "claude-opus-4-8",
    max_tokens: 16000,
    thinking: { type: "adaptive" },
    output_config: { effort: "high" },
    system: prompt.system,
    messages: [{ role: "user", content: prompt.user }]
  });

  if (response.stop_reason === "refusal") {
    throw new Error("Anthropic request refused");
  }

  const text = response.content
    .filter((block) => block.type === "text")
    .map((block) => block.text)
    .join("\n")
    .trim();

  const svg = extractSvg(text);
  if (!svg) {
    throw new Error(`Provider did not return SVG for ${template.template_id}`);
  }
  return svg;
}

function extractSvg(text: string) {
  const start = text.indexOf("<svg");
  const end = text.lastIndexOf("</svg>");
  if (start < 0 || end < 0 || end <= start) return null;
  return text.slice(start, end + "</svg>".length);
}
