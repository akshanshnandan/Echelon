export const integrated = process.env.ECHELON_INTEGRATED_TRAILER === "1";
export const mediaDirectory = integrated ? "docs/phase35c-trailer" : "docs/experimental-battlefield/captures";
export const sourceFile = mediaDirectory + (integrated ? "/tactical-source.json" : "/arena-cinematic-source.json");
export const renderDirectory = integrated ? "runs/field-arena/integrated" : "runs/field-arena/phase35c-render";
export const trailerFile = mediaDirectory + (integrated ? "/echelon-v2-trailer.mp4" : "/arena-cinematic-v2.mp4");
