import type { JournalLayoutPlan, JournalLayoutPhoto, JournalPhotoProfile } from "./autoJournalProtocol";

type Rect = { left: number; top: number; width: number; height: number };
type Measure = (text: string, size: number) => number;
type Style = JournalLayoutPlan["layoutStyle"];
export type PhotoFrame = Rect & {
  id: string; angle: number; tone: JournalLayoutPhoto["treatment"]; role: JournalLayoutPhoto["role"];
  caption: string;
};
type Caption = Rect & { frameId: string; lines: string[]; fontSize: number; angle: number };
export type Sheet = { frames: PhotoFrame[]; captions: Caption[]; notes: string[]; noteTop: number };

function linesFor(text: string, width: number, size: number, measure: Measure) {
  const lines: string[] = [];
  let line = "", used = 0;
  const closing = /^[，。、：；？！）》】」』”’…,.!?:;)]/u;
  const opening = /[（《【「『“‘(]$/u;
  for (const char of text.trim()) {
    const advance = measure(char, size + 0.5);
    if (line && used + advance > width - 5) {
      const previous = [...line];
      let carry = "";
      while (previous.length > 1 && (closing.test(carry + char) || opening.test(previous.at(-1)!))) {
        carry = previous.pop()! + carry;
      }
      lines.push(previous.join(""));
      line = carry;
      used = [...carry].reduce((sum,c) => sum + measure(c,size + .5),0);
    }
    line += char;
    used += advance;
  }
  if (line) lines.push(line);
  return lines;
}

// Each band is divided by relative weights. Try both reading directions.
function divide(rect: Rect, weights: number[], vertical: boolean, gap: number) {
  const unit = ((vertical ? rect.height : rect.width) - gap * (weights.length - 1)) /
    weights.reduce((sum, weight) => sum + weight, 0);
  let offset = 0;
  return weights.map(weight => {
    const length = unit * weight;
    const cell = vertical ? { ...rect, top: rect.top + offset, height: length }
      : { ...rect, left: rect.left + offset, width: length };
    offset += length + gap;
    return cell;
  });
}

function fitGroup(cell: Rect, item: JournalLayoutPhoto, profile: JournalPhotoProfile, measure: Measure,
  style: Style, index: number) {
  const airy = style === "airy";
  const size = item.role === "hero" ? 13 : 12;
  const aspect = profile.aspect;
  const angle = (index % 2 ? 1 : -1) * (airy ? 0.65 : style === "collage" ? 2.2 : 1.3);
  const scale = airy ? 0.89 : 1;
  const solutions = [];
  for (const placement of ["below","above","left","right"]) {
    const side = placement === "left" || placement === "right";
    const width = side ? Math.min(196, cell.width * 0.41) : cell.width - 12;
    const lines = linesFor(item.caption, width, size, measure);
    const height = lines.length * size * 1.55 + 4;
    const textWidth = lines.length && side ? width + 12 : 0;
    const textHeight = lines.length && !side ? height + 8 : 0;
    if (side && (!lines.length || height > cell.height - 8)) continue;
    const roomW = cell.width - textWidth - 36;
    const roomH = cell.height - textHeight - 40;
    if (roomW < 66 || roomH < 66) continue;
    // Keep faces and identified subjects fully in frame. Limit other crops to 18%.
    const protectedArea = profile.semantic?.primarySubjectBox || profile.semantic?.peopleCount || item.role === "sticker";
    const ratio = protectedArea ? aspect : Math.max(aspect * .82, Math.min(aspect / .82, roomW / roomH));
    const w = Math.min(roomW, roomH * ratio) * scale;
    const h = w / ratio;
    const minEdge = Math.min(w,h);
    if (Math.max(w,h) < 86 || (minEdge < 63 && aspect > .45 && aspect < 2.2)) continue;
    const left = cell.left + (cell.width - textWidth - w) / 2 + (placement === "left" ? textWidth : 0);
    const top = cell.top + (cell.height - textHeight - h) / 2 + (placement === "above" ? textHeight : 0);
    const frame: PhotoFrame = { id:item.id, left, top, width:w, height:h, angle, role:item.role,
      tone:item.treatment, caption:item.caption };
    const caption: Caption | null = lines.length ? {
      frameId:item.id, lines, width, height, fontSize:size, angle:angle * .18,
      left: side ? (placement === "left" ? cell.left + 4 : cell.left + cell.width - width - 4) : cell.left + 6,
      top: side ? cell.top + (cell.height - height) / 2 :
        placement === "above" ? top - height - 24 : top + h + 23,
    } : null;
    const weight = item.role === "hero" ? 1.65 : item.size === "small" ? .8 : 1;
    const preferred = item.captionPlacement === placement || (placement === "below" && (!item.captionPlacement || item.captionPlacement === "auto"));
    const score = Math.sqrt(w * h) * weight + Math.min(minEdge, 115) * .55 + (preferred ? 12 : 0)
      - Math.abs(Math.log(ratio / aspect)) * 120;
    solutions.push({frame,caption,score});
  }
  return solutions.sort((a,b) => b.score - a.score)[0];
}

function arrange(items: JournalLayoutPhoto[], profiles: Map<string,JournalPhotoProfile>, style: Style,
  notes: string[], measure: Measure): Sheet | undefined {
  const noteTop = 772 - notes.length * 21;
  const area = {left:34, top:124, width:552, height:noteTop - 142};
  const gap = style === "airy" ? 22 : style === "collage" ? 6 : 12;
  const partitions: number[][][] = [
    [], [[1]], [[1,1],[2]], [[1,2],[2,1],[3],[1,1,1]], [[2,2],[1,3],[3,1],[1,1,2]],
    [[2,3],[3,2],[1,2,2],[2,1,2],[2,2,1]], [[3,3],[2,2,2],[1,2,3],[3,2,1]],
  ];
  let best: Sheet | undefined;
  let bestScore = -Infinity;
  const hero = items.find(item => item.role === "hero") ?? items[0];
  for (const split of partitions[items.length]) {
    for (const vertical of [true,false]) {
      for (const emphasis of [1, 1.32, 1.62]) {
        const bands = divide(area, split.map((n,i) => (i === 0 ? emphasis : 1) * (n === 1 ? .96 : 1)), vertical, gap);
        const cells = bands.flatMap((band,i) => divide(band, Array.from({length:split[i]},(_,j) =>
          i === 0 && j === 0 ? emphasis : 1), !vertical, gap));
        const frames: PhotoFrame[] = [], captions: Caption[] = [];
        let score = 0;
        for (const [index,cell] of cells.entries()) {
          const item = items[index];
          const solution = fitGroup(cell,item,profiles.get(item.id)!,measure,style,index);
          if (!solution) break;
          frames.push(solution.frame);
          if (solution.caption) captions.push(solution.caption);
          score += solution.score;
        }
        if (frames.length !== items.length) continue;
        if (style === "airy" && !vertical) score += 95;
        if (style === "collage" && vertical) score += 100;
        if (style === "story" && vertical && split[0] === 1) score += 110;
        if (style === "asymmetric" && emphasis > 1) score += 40;
        const mirror = style === "airy" || (style !== "collage" && hero.region.endsWith("right"));
        if (mirror) for (const box of [...frames,...captions]) box.left = 620 - box.left - box.width;
        for (const frame of frames) {
          const region = items.find(item => item.id === frame.id)!.region;
          if (region.endsWith(frame.left + frame.width / 2 < 310 ? "left" : "right")) score += 9;
          if (region.startsWith(frame.top + frame.height / 2 < 400 ? "top" : "bottom")) score += 9;
        }
        if (score > bestScore) {
          bestScore = score;
          best = {frames,captions,notes,noteTop};
        }
      }
    }
  }
  return best;
}

export function layoutJournal(plan: JournalLayoutPlan, photos: JournalPhotoProfile[], measure: Measure): Sheet[] {
  const profiles = new Map(photos.map(photo => [photo.id, photo]));
  const items = [...plan.photos].sort((a,b) => Number(b.role === "hero") - Number(a.role === "hero"));
  if (items.length < 3 || items.length > 6 || photos.some(photo => !Number.isFinite(photo.aspect) || photo.aspect <= 0) ||
      items.length !== profiles.size || new Set(items.map(item => item.id)).size !== profiles.size ||
      items.some(item => !profiles.has(item.id))) throw new Error("Invalid photo mapping");
  const notes = plan.notes.flatMap(note => linesFor(note, 494, 13, measure));
  const fit = (group: JournalLayoutPhoto[], copy: string[]) => arrange(group,profiles,plan.layoutStyle,copy,measure);
  const single = fit(items, notes);
  if (single && (items.length < 4 || single.frames.every(frame => Math.sqrt(frame.width * frame.height) >=
      (plan.layoutStyle === "airy" ? 125 : 100)))) return [single];
  const middle = Math.ceil(items.length / 2);
  const split = Math.ceil(notes.length / 2);
  const first = fit(items.slice(0,middle),notes.slice(0,split));
  const second = fit(items.slice(middle),notes.slice(split));
  if (first && second) return [first,second];
  if (single) return [single];
  throw new Error("Layout does not fit");
}
