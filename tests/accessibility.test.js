import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const styles = await readFile(new URL("../src/styles.css", import.meta.url), "utf8");

function ruleBody(selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = styles.match(new RegExp(`${escaped}\\s*\\{([\\s\\S]*?)\\n\\}`, "m"));
  assert.ok(match, `expected CSS rule ${selector}`);
  return match[1];
}

function hexToken(block, name) {
  const match = block.match(new RegExp(`${name}:\\s*(#[\\da-fA-F]{6})`));
  assert.ok(match, `expected ${name} to be a hex color token`);
  return match[1];
}

function rgb(hex) {
  return hex.match(/[\da-fA-F]{2}/g).map((part) => Number.parseInt(part, 16));
}

function luminance(hex) {
  const channels = rgb(hex).map((channel) => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function contrast(first, second) {
  const values = [luminance(first), luminance(second)].sort((a, b) => b - a);
  return (values[0] + 0.05) / (values[1] + 0.05);
}

test("dark and light text tokens meet AA contrast on their theme canvas", () => {
  const themes = [
    { name: "dark", block: ruleBody(":root"), canvas: "#080f1c" },
    { name: "light", block: ruleBody(':root[data-theme="light"]'), canvas: "#f3f6fc" },
  ];
  const textTokens = ["--ink", "--ink-soft", "--muted", "--muted-strong", "--accent", "--accent-cyan", "--focus-ring", "--risk-low", "--risk-medium", "--risk-high", "--risk-critical"];

  for (const theme of themes) {
    for (const token of textTokens) {
      const ratio = contrast(hexToken(theme.block, token), theme.canvas);
      assert.ok(ratio >= 4.5, `${theme.name} ${token} contrast ${ratio.toFixed(2)} is below 4.5:1`);
    }
  }
});

test("primary-button text stays AA-compliant beneath the top highlight", () => {
  const darkTheme = ruleBody(":root");
  const start = hexToken(darkTheme, "--button-accent-start");
  const end = hexToken(darkTheme, "--button-accent-end");
  const highlight = darkTheme.match(/--button-highlight:\s*rgb\(255 255 255\s*\/\s*(\d+)%\)/);
  assert.ok(highlight, "expected a tokenized button highlight opacity");
  const alpha = Number(highlight[1]) / 100;
  const composite = (color) => {
    const channels = rgb(color).map((channel) => Math.round(channel * (1 - alpha) + 255 * alpha));
    return `#${channels.map((channel) => channel.toString(16).padStart(2, "0")).join("")}`;
  };
  for (const color of [start, end, composite(start), composite(end)]) {
    assert.ok(contrast("#ffffff", color) >= 4.5, `white button text contrast on ${color} is below 4.5:1`);
  }
});
