import { Buffer } from "buffer";
import { showcasePhotoUrl, uploadShowcasePhoto } from "./api";
import { studioDraft, studioInput, type Editing, type StudioProps } from "./studioModel";

export async function bannerLinks(draft: StudioProps["state"]["draft"]) {
  const paths = draft.studio?.ads.flatMap((a) => (a.path ? [a.path] : [])) ?? [];
  return Object.fromEntries(await Promise.all(paths.map(async (path) => [path, await showcasePhotoUrl(path)] as const)));
}
export async function readEditor(props: StudioProps) {
  const input = studioInput(props);
  const links = await bannerLinks(props.state.draft);
  input.config.ads = input.config.ads.map((a) => (a.path ? { ...a, url: links[a.path] } : a));
  return input;
}
export function callbacks(current: () => StudioProps) {
  return {
    preview: (target: string) => current().preview(target),
    upload: async (data: string) => {
      if (!data.startsWith("data:image/jpeg;base64,") || data.length > 2800000) throw Error("اختاري صورة أصغر.");
      const path = await uploadShowcasePhoto("cover", Buffer.from(data.slice(data.indexOf(",") + 1), "base64"));
      const url = await showcasePhotoUrl(path);
      if (!url) throw Error("تعذّر فتح الصورة بعد الرفع.");
      return { path, url };
    },
    save: async (config: Editing, pause?: string) => {
      const props = current();
      const state = await (pause ? props.pause(pause) : props.save(studioDraft(props.state.draft, config)));
      return readEditor({ ...props, state, desk: { ...props.desk, draft: state.draft } });
    },
  };
}
