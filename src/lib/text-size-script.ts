import { STORAGE_KEYS } from "@/lib/storage";

/** Root font sizes. Kept apart from the hook so the server layout can use them. */
export const TEXT_SIZES = { normal: "100%", large: "112.5%", larger: "125%" } as const;

/** Runs before first paint so the page doesn't jump to the saved size. */
export const TEXT_SIZE_SCRIPT = `try{var s=${JSON.stringify(TEXT_SIZES)}[JSON.parse(localStorage.getItem(${JSON.stringify(
  STORAGE_KEYS.textSize
)}))];if(s)document.documentElement.style.fontSize=s}catch(e){}`;
