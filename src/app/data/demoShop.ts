export interface DemoCustomWorkListing {
  id: string;
  creator: string;
  username: string;
  title: string;
  description: string;
  category: string;
  price: number;
  turnaround: string;
  slots: number;
  featured: boolean;
}

export const demoCustomWorkListings: DemoCustomWorkListing[] = [
  { id: "1", creator: "Moss & Moon", username: "mossandmoon", title: "Fantasy character illustration", description: "Detailed character art with soft colours, magical details and a whimsical atmosphere.", category: "Illustration", price: 45, turnaround: "7–14 days", slots: 3, featured: true },
  { id: "2", creator: "PaperCrow", username: "papercrow", title: "Short story commission", description: "A custom short story written around your characters, ideas or prompts.", category: "Writing", price: 25, turnaround: "5–10 days", slots: 5, featured: false },
  { id: "3", creator: "Little Fern Studio", username: "littlefernstudio", title: "Handmade crochet plushie", description: "A made-to-order little creature, lovingly crocheted in your choice of colours.", category: "Handmade", price: 35, turnaround: "2–3 weeks", slots: 2, featured: true },
  { id: "4", creator: "PixelWitch", username: "pixelwitch", title: "Pixel art character", description: "A custom pixel character suitable for indie games, avatars or personal projects.", category: "Games & Digital", price: 20, turnaround: "3–7 days", slots: 4, featured: false },
  { id: "5", creator: "Ink & Ivy", username: "inkandivy", title: "Poetry written for you", description: "A personalised poem inspired by a memory, person, place or feeling.", category: "Writing", price: 15, turnaround: "3–5 days", slots: 6, featured: false },
  { id: "6", creator: "Starling Studio", username: "starlingstudio", title: "Custom illustrated portrait", description: "A soft, stylised portrait of you, a friend, a pet or an original character.", category: "Illustration", price: 60, turnaround: "1–2 weeks", slots: 1, featured: false },
];
