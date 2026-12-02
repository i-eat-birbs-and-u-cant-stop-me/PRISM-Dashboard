(() => {
const FONT_STACKS = {
  system: '"SFMono-Regular", "Consolas", "Liberation Mono", monospace',
  arial: "Arial, sans-serif",
  verdana: "Verdana, sans-serif",
  trebuchet: '"Trebuchet MS", sans-serif',
  georgia: "Georgia, serif",
  courier: '"Courier New", monospace'
};

function sanitizeGeneratedCss(css) {
  if (typeof css !== "string" || css.length > 5000) {
    throw new Error("The generated CSS is empty or too long.");
  }

  const safeSelectors = new Set([
    "body",
    "body[data-theme]",
    ".app-shell",
    ".system-header",
    ".dashboard-grid",
    ".module-grid",
    ".module-grid .panel",
    ".panel",
    ".panel-focus",
    ".panel-schedule",
    ".panel-deadlines",
    ".panel-priority",
    ".panel-notes",
    ".panel-clock",
    ".panel-todo",
    ".panel-launch",
    ".panel-label",
    ".clock-time",
    ".profile-overview",
    ".todo-list",
    ".launch-grid",
    ".schedule-list",
    ".deadline-list",
    ".priority-list",
    ".notes-input"
  ]);
  const safeFontFamilies = new Set(Object.values(FONT_STACKS));
  const safeProperties = new Set([
    "width", "max-width", "min-height", "grid-template-columns", "grid-column",
    "display", "column-count", "gap", "row-gap", "column-gap", "padding",
    "margin", "margin-top", "margin-bottom", "font-family", "font-size",
    "font-weight", "letter-spacing", "line-height", "text-align",
    "align-items", "justify-items", "justify-content", "border-radius", "text-transform",
    "--bg-1", "--bg-2", "--panel", "--panel-alt", "--grid-line", "--text",
    "--muted", "--green", "--cyan", "--pink", "--warning", "--shadow-green", "--shadow-cyan"
  ]);
  const source = css.trim();

  if (!source || /[@<>\\]|\/\*|\*\/|url\s*\(|expression\s*\(|!important/i.test(source)) {
    throw new Error("The generated CSS included unsupported or unsafe syntax.");
  }

  const rules = [];
  const rulePattern = /\s*([^{}]+)\{([^{}]*)\}/gy;
  let match;
  let consumedLength = 0;
  while ((match = rulePattern.exec(source)) !== null) {
    consumedLength = rulePattern.lastIndex;
    const selectors = match[1].split(",").map((selector) => selector.trim());
    if (!selectors.length || selectors.some((selector) => !safeSelectors.has(selector))) {
      throw new Error("The generated CSS tried to style something outside the dashboard layout.");
    }

    const declarations = [];
    const themeDeclarations = [];
    for (const rawDeclaration of match[2].split(";")) {
      const declaration = rawDeclaration.trim();
      if (!declaration) {
        continue;
      }
      const separator = declaration.indexOf(":");
      if (separator < 1) {
        throw new Error("The generated CSS contains an invalid declaration.");
      }

      const property = declaration.slice(0, separator).trim().toLowerCase();
      let value = declaration.slice(separator + 1).trim();
      if (property === "grid-template-columns") {
        value = value.replace(/^repeat\(\s*([1-4])\s*,\s*1fr\s*\)$/, "repeat($1, minmax(0, 1fr))");
      }
      if (!safeProperties.has(property) || !isSafeLayoutCssValue(property, value, selectors, safeFontFamilies)) {
        // Model output can contain harmless extra declarations. Keep only the
        // independently validated allowlist instead of discarding a usable theme.
        continue;
      }
      if (property.startsWith("--")) {
        themeDeclarations.push(`${property}: ${value}`);
      } else {
        declarations.push(`${property}: ${value}`);
      }
    }

    if (themeDeclarations.length) {
      rules.push(`body[data-theme] { ${themeDeclarations.join("; ")}; }`);
    }
    if (declarations.length) {
      rules.push(`${selectors.join(", ")} { ${declarations.join("; ")}; }`);
    }
  }

  if (!rules.length || consumedLength !== source.length) {
    throw new Error("The generated CSS could not be safely parsed.");
  }
  return rules.join("\n");
}

function isSafeLayoutCssValue(property, value, selectors, safeFontFamilies) {
  const isOnly = (...allowedSelectors) => selectors.every((selector) => allowedSelectors.includes(selector));
  const isThemeProperty = property.startsWith("--");
  const isThemeSelector = isOnly("body", "body[data-theme]");
  if (isThemeProperty) {
    if (!isThemeSelector) {
      return false;
    }
    if (/^#[0-9a-fA-F]{6}$/.test(value)) {
      return true;
    }
    const rgba = value.match(/^rgba\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(0(?:\.\d+)?|1(?:\.0+)?)\s*\)$/);
    return rgba !== null && rgba.slice(1, 4).every((component) => Number(component) <= 255);
  }
  const lengths = value.split(/\s+/);
  const isPixelLength = (item, max = 48) => {
    const match = item.match(/^(\d+(?:\.\d+)?)px$/);
    return match !== null && Number(match[1]) <= max;
  };

  if (["gap", "row-gap", "column-gap", "padding", "margin", "margin-top", "margin-bottom"].includes(property)) {
    return lengths.length <= (["gap", "row-gap", "column-gap", "margin-top", "margin-bottom"].includes(property) ? 1 : 4)
      && lengths.every((length) => isPixelLength(length));
  }

  switch (property) {
    case "width":
    case "max-width":
      return isOnly(".app-shell") && /^(?:\d{3,4}px|100%)$/.test(value);
    case "min-height":
      return isOnly(".panel", ".panel-focus", ".panel-schedule", ".panel-deadlines", ".panel-priority", ".panel-notes", ".panel-clock", ".panel-todo", ".panel-launch")
        && isPixelLength(value, 600);
    case "grid-template-columns":
      return isOnly(".dashboard-grid", ".module-grid", ".profile-overview")
        && (/^repeat\(\s*[1-4]\s*,\s*minmax\(0,\s*1fr\)\s*\)$/.test(value)
          || /^(?:\d+(?:\.\d+)?fr\s*){1,4}$/.test(value));
    case "grid-column":
      return selectors.every((selector) => selector.startsWith(".panel-"))
        && /^(?:span [1-3]|1 \/ -1)$/.test(value);
    case "display":
      return isOnly(".dashboard-grid", ".module-grid", ".profile-overview") && value === "grid";
    case "column-count":
      return isOnly(".module-grid") && /^[1-4]$/.test(value);
    case "font-family":
      return safeFontFamilies.has(value);
    case "font-size": {
      const size = value.match(/^(\d+(?:\.\d+)?)(px|rem)$/);
      if (!size) {
        return false;
      }
      const amount = Number(size[1]);
      return size[2] === "px" ? amount >= 12 && amount <= 64 : amount >= 0.75 && amount <= 4;
    }
    case "font-weight":
      return /^(?:400|500|600|700|normal|bold)$/.test(value);
    case "border-radius":
      return isPixelLength(value, 32);
    case "text-transform":
      return /^(?:none|uppercase|lowercase|capitalize)$/.test(value);
    case "letter-spacing": {
      const spacing = value.match(/^(-?\d+(?:\.\d+)?)(px|em)$/);
      return spacing !== null && Number(spacing[1]) >= -0.2 && Number(spacing[1]) <= 0.5;
    }
    case "line-height": {
      const height = Number(value);
      return /^\d+(?:\.\d+)?$/.test(value) && height >= 1 && height <= 2;
    }
    case "text-align":
      return /^(?:left|right|center)$/.test(value);
    case "align-items":
    case "justify-items":
      return /^(?:start|end|center|stretch)$/.test(value);
    case "justify-content":
      return /^(?:start|end|center|stretch|space-between|space-around)$/.test(value);
    default:
      return false;
  }
}

function sanitizeArtwork(artwork) {
  if (artwork === null || artwork === undefined) {
    return null;
  }
  const sanitizeImage = (image) => {
    if (typeof image !== "string"
      || image.length > 1000000 || image.length < 8 || image.length % 4 !== 0
      || !/^\/9j\/[A-Za-z0-9+/]*={0,2}$/.test(image)) {
      throw new Error("The generated image has an invalid format or size.");
    }
    let bytes;
    try {
      bytes = atob(image);
    } catch (error) {
      throw new Error("The generated image is not valid base64.");
    }
    if (bytes.charCodeAt(bytes.length - 2) !== 0xff || bytes.charCodeAt(bytes.length - 1) !== 0xd9) {
      throw new Error("The generated image is not a complete JPEG.");
    }
    return image;
  };
  if (typeof artwork === "object" && !Array.isArray(artwork) && "images" in artwork) {
    if (typeof artwork.pawNumbers !== "boolean" || !Array.isArray(artwork.images) || artwork.images.length !== 3) {
      throw new Error("The generated image collection has an invalid format.");
    }
    if (artwork.animations !== undefined && (!Array.isArray(artwork.animations) || artwork.animations.length !== 3
      || artwork.animations.some((animation) => !["none", "float", "sway", "twinkle"].includes(animation)))) {
      throw new Error("The generated image animations are invalid.");
    }
    return {
      images: artwork.images.map(sanitizeImage),
      pawNumbers: artwork.pawNumbers,
      ...(artwork.animations !== undefined ? { animations: artwork.animations.slice() } : {})
    };
  }
  if (typeof artwork === "object" && !Array.isArray(artwork) && "image" in artwork) {
    if (typeof artwork.pawNumbers !== "boolean") {
      throw new Error("The generated image has an invalid format.");
    }
    return { image: sanitizeImage(artwork.image), pawNumbers: artwork.pawNumbers };
  }
  if (typeof artwork !== "object" || Array.isArray(artwork)
    || !Array.isArray(artwork.shapes) || artwork.shapes.length < 1 || artwork.shapes.length > 40
    || typeof artwork.pawNumbers !== "boolean") {
    throw new Error("The generated artwork has an invalid format.");
  }
  const number = (value) => {
    if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 100) {
      throw new Error("Artwork coordinates must be numbers between 0 and 100.");
    }
    return value;
  };
  const shapes = artwork.shapes.map((shape) => {
    if (!shape || typeof shape !== "object" || Array.isArray(shape)
      || typeof shape.fill !== "string" || !/^#[0-9a-f]{6}$/i.test(shape.fill)) {
      throw new Error("The generated artwork contains an invalid shape or color.");
    }
    if (shape.type === "circle") {
      return { type: "circle", cx: number(shape.cx), cy: number(shape.cy), r: number(shape.r), fill: shape.fill };
    }
    if (shape.type === "ellipse") {
      return { type: "ellipse", cx: number(shape.cx), cy: number(shape.cy), rx: number(shape.rx), ry: number(shape.ry), fill: shape.fill };
    }
    if (shape.type === "polygon") {
      if (!Array.isArray(shape.points) || shape.points.length < 3 || shape.points.length > 20) {
        throw new Error("The generated artwork contains an invalid polygon.");
      }
      return {
        type: "polygon",
        points: shape.points.map((point) => {
          if (!Array.isArray(point) || point.length !== 2) {
            throw new Error("The generated artwork contains an invalid point.");
          }
          return [number(point[0]), number(point[1])];
        }),
        fill: shape.fill
      };
    }
    throw new Error("The generated artwork contains an unsupported shape.");
  });
  return { shapes, pawNumbers: artwork.pawNumbers };
}

globalThis.PRISMThemeCss = Object.freeze({ sanitize: sanitizeGeneratedCss, sanitizeArtwork, FONT_STACKS });
})();
