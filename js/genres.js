// 드럼 장르·리듬: FRET LAB v2.16.0 data/backing-genres.js의 8개 장르와 장르별 리듬을 그대로 가져옴
// 리듬 아이디는 audio/backing.js의 STYLES
import { STYLES } from "./audio/backing.js";

export const GENRES = [
  { id: "blues", name: "블루스", styles: ["shuffle", "slow-blues", "straight"] },
  { id: "neosoul", name: "네오소울", styles: ["neo-soul", "half-time"] },
  { id: "rnb", name: "R&B", styles: ["rnb", "half-time"] },
  { id: "pop", name: "팝", styles: ["straight", "half-time", "reggae"] },
  { id: "funk", name: "펑크(Funk)", styles: ["funk"] },
  { id: "rock", name: "록", styles: ["rock", "straight"] },
  { id: "metal", name: "메탈", styles: ["metal"] },
  { id: "jazz", name: "재즈", styles: ["swing", "bossa", "smooth-jazz"] }
];
export const genreById = id => GENRES.find(g => g.id === id) || GENRES[3];
export const styleName = id => STYLES[id] || id;
