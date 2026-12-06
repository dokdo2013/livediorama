import type { Preview } from "@storybook/html";
import { withThemeByDataAttribute } from "@storybook/addon-themes";
import "../src/design-system/tokens.css";
import "../src/design-system/components.css";
import { setLang } from "../src/i18n";
import type { Locale, SurfaceMode } from "../src/types/diorama";

const preview: Preview = {
  globalTypes: {
    locale: {
      description: "UI locale (EN default / KO)",
      toolbar: {
        icon: "globe",
        items: [
          { value: "en", title: "English (Default)" },
          { value: "ko", title: "한국어" },
        ],
        dynamicTitle: true,
      },
    },
    surface: {
      description: "LiveDiorama surface",
      toolbar: {
        icon: "browser",
        items: [
          { value: "explore", title: "Explore" },
          { value: "monitor", title: "Monitor (TV)" },
        ],
        dynamicTitle: true,
      },
    },
    backdrop: {
      description: "Canvas backdrop",
      toolbar: {
        icon: "photo",
        items: [
          { value: "map", title: "Harbor Map" },
          { value: "plain", title: "Plain Surface" },
        ],
        dynamicTitle: true,
      },
    },
  },
  initialGlobals: {
    locale: "en",
    surface: "explore",
    backdrop: "map",
  },
  decorators: [
    withThemeByDataAttribute({
      themes: {
        Day: "day",
        Dusk: "dusk",
        Night: "night",
      },
      defaultTheme: "Day",
      attributeName: "data-theme",
    }),
    (story, context) => {
      const locale = (context.globals.locale === "ko" ? "ko" : "en") as Locale;
      const surface = (context.globals.surface === "monitor" ? "monitor" : "explore") as SurfaceMode;
      const backdrop = context.globals.backdrop === "plain" ? "plain" : "map";

      setLang(locale);
      document.documentElement.lang = locale;
      document.documentElement.dataset.surface = surface;

      const wrap = document.createElement("div");
      wrap.className = "sb-stage-wrap";
      wrap.dataset.backdrop = backdrop;

      const rendered = story();
      if (typeof rendered === "string") {
        wrap.innerHTML = rendered;
      } else if (rendered instanceof Node) {
        wrap.appendChild(rendered);
      }
      return wrap;
    },
  ],
  parameters: {
    layout: "fullscreen",
    controls: {
      matchers: {
        color: /(background|color)$/i,
        date: /Date$/i,
      },
    },
  },
};

export default preview;
