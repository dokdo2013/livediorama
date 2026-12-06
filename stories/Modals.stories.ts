import type { Meta, StoryObj } from "@storybook/html";
import { createAboutModal, createCollectionModal } from "../src/design-system/modals";
import { t } from "../src/i18n";
import type { Locale } from "../src/types/diorama";

const meta: Meta = {
  title: "Modals/Dialogs",
  tags: ["autodocs"],
};

export default meta;

function getStoryLocale(globals: Record<string, unknown>): Locale {
  return globals.locale === "ko" ? "ko" : "en";
}

export const CollectionModal: StoryObj = {
  render: (_args, { globals }) => {
    const loc = getStoryLocale(globals);
    const wrap = document.createElement("div");
    wrap.style.position = "relative";
    wrap.style.height = "580px";

    const modal = createCollectionModal({
      title: `${t("collectionTitle", null, loc)} (4)`,
      subtitle: t("collectionSubtitle", { scene: t("sceneNewTitle", null, loc) }, loc),
      emptyText: t("collectionEmpty", null, loc),
      closeLabel: t("close", null, loc),
      activeFilter: "all",
      filters: [
        { value: "all", label: t("filterAll", null, loc) },
        { value: "cargo", label: t("typeCargo", null, loc) },
        { value: "tanker", label: t("typeTanker", null, loc) },
        { value: "passenger", label: t("typePassenger", null, loc) },
        { value: "tug", label: t("typeTug", null, loc) },
      ],
      vessels: [
        {
          id: "1",
          name: "CORCOVADO",
          category: "cargo",
          categoryLabel: t("typeCargo", null, loc),
          flag: "MH",
          lengthM: 299,
          maxSog: 14.2,
        },
        {
          id: "2",
          name: "SEASMILE",
          category: "cargo",
          categoryLabel: t("typeCargo", null, loc),
          flag: "LR",
          lengthM: 255,
          maxSog: 11.8,
        },
        {
          id: "3",
          name: "PHOENIX D",
          category: "tanker",
          categoryLabel: t("typeTanker", null, loc),
          flag: "PA",
          lengthM: 182,
          maxSog: 9.6,
        },
        {
          id: "4",
          name: "SEONG HEE",
          category: "passenger",
          categoryLabel: t("typePassenger", null, loc),
          flag: "KR",
          lengthM: 161,
          maxSog: 15.1,
        },
      ],
    });
    modal.style.position = "absolute";
    wrap.appendChild(modal);
    return wrap;
  },
};

export const AboutModal: StoryObj = {
  render: (_args, { globals }) => {
    const loc = getStoryLocale(globals);
    const wrap = document.createElement("div");
    wrap.style.position = "relative";
    wrap.style.height = "560px";

    const modal = createAboutModal({
      title: t("aboutTitle", null, loc),
      closeLabel: t("close", null, loc),
      intro: t("aboutIntro", null, loc),
      dataTitle: t("aboutDataTitle", null, loc),
      credits: [
        t("aboutMapCredit", null, loc),
        t("aboutAisCredit", null, loc),
        t("aboutAviationCredit", null, loc),
        t("aboutRailTrafficCredit", null, loc),
        t("aboutWeatherCredit", null, loc),
      ],
      vtsNote: t("aboutVtsNote", null, loc),
      nextSceneNote: t("aboutNextScene", null, loc),
      githubLabel: t("aboutOpenSource", null, loc),
      githubUrl: "https://github.com/dokdo2013/livediorama",
      storybookLabel: t("aboutStorybook", null, loc),
      storybookUrl: "/storybook/",
    });
    modal.style.position = "absolute";
    wrap.appendChild(modal);
    return wrap;
  },
};
