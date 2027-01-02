import { Source_Serif_4 } from "next/font/google";

/** The reading face for post text. Loaded, so Windows and Android get it too. */
const serif = Source_Serif_4({ subsets: ["latin"], style: ["normal", "italic"], variable: "--font-tv-serif", display: "swap" });
export const postFont = serif.variable;
