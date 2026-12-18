// Visual plan: which kind of picture suits this post, built only from verified product facts.
// The plan is data. Today the autopilot posts the owner's photos, web pictures or AI illustrations (src/store.js makeImage);
// this file also defines the interface a better image service can plug into later, without touching the posting flow.

export const VISUAL_STYLES = {
  hero: { code: 'A', th: 'ภาพสินค้าหลัก สะอาด เห็นรายละเอียดชัด' },
  lifestyle: { code: 'B', th: 'ภาพสินค้าในบริบทการใช้งานจริง' },
  detail: { code: 'C', th: 'ภาพเน้นรายละเอียด วัสดุ หรือคุณสมบัติที่มีข้อมูลรองรับ' },
  benefit: { code: 'D', th: 'ภาพสื่อประโยชน์ของสินค้าให้เข้าใจง่าย' },
  problem_solution: { code: 'E', th: 'ภาพแสดงสถานการณ์ปัญหาและแนวทางแก้ไข' },
  comparison: { code: 'F', th: 'ภาพเปรียบเทียบเฉพาะข้อมูลที่มีหลักฐาน' }
};
const BY_ANGLE = { problem_solution: 'problem_solution', desire: 'lifestyle', curiosity: 'benefit', practical_review: 'detail', comparison: 'comparison', lifestyle: 'lifestyle', value: 'hero' };

// Extra AI-illustration shots for each style (only used when the owner has no photo and no web picture).
const AI_ANGLES = {
  hero: [', clean studio hero shot, soft shadow', ', close-up detail shot'],
  lifestyle: [', in a cozy home setting', ', in an everyday use setting'],
  detail: [', macro close-up of material and texture', ', clean studio hero shot'],
  benefit: [', bright clean scene that suggests everyday convenience', ', close-up detail shot'],
  problem_solution: [', tidy organised scene after the problem is solved', ', close-up detail shot'],
  comparison: [', clean studio hero shot', ', close-up detail shot']
};

const cut = (s, n) => { const a = Array.from(String(s || '').trim()); return a.length <= n ? a.join('') : a.slice(0, n).join('').trim(); };

// assets: what the post will really use ({ own: n, web: n, link: bool })
export function planVisual({ p, brief, angle, assets = {}, hasSibling = false }) {
  let style = BY_ANGLE[angle] || 'hero';
  // a comparison picture needs evidence from a second real product
  if (style === 'comparison' && !hasSibling) style = 'detail';
  // detail pictures need a verified feature to point at
  if (style === 'detail' && !(brief?.benefits || []).length) style = 'hero';
  const real = assets.own > 0 ? 'owner_photo' : assets.web > 0 ? 'web_image' : assets.link ? 'link_image' : null;
  const shots = [];
  if (real) shots.push({ role: 'primary', source: real, instruction: 'ใช้ภาพจริงของสินค้า ห้ามตัดต่อหรือแก้จนรูปลักษณ์ต่างจากของจริง' });
  else shots.push({ role: 'primary', source: 'ai_illustration', instruction: 'ภาพประกอบสร้างด้วย AI ต้องติดป้าย ห้ามวาดแบรนด์ โลโก้ ข้อความ หรือคน' });
  const benefit = (brief?.benefits || [])[0]?.text;
  // on-image text: short, from verified facts only, no numbers that the product data does not contain
  const overlay = { headline: cut(p.name, 28), sub: benefit ? cut(benefit, 32) : '' };
  return {
    style, code: VISUAL_STYLES[style].code, description: VISUAL_STYLES[style].th, shots, overlay,
    ai_angles: AI_ANGLES[style],
    ai_prompt: `Advertising background scene, ${style.replace('_', ' ')} style, clean uncluttered composition, professional soft lighting, realistic, empty space for a real product photo. No product, no logo, no text, no people.`,
    constraints: ['สินค้าเป็นจุดสนใจหลัก', 'องค์ประกอบสะอาด ไม่รก', 'ข้อความบนภาพสั้น อ่านง่าย', 'ห้ามสร้างคุณสมบัติที่สินค้าไม่มี', 'ใช้เฉพาะภาพที่มีสิทธิ์ใช้งาน']
  };
}

// Image service interface. A provider is { name, generate({ prompt, ratio }) -> base64 JPEG | null }.
// Register another one (for example a compositing service that renders plan.overlay on a real photo) and set IMAGE_PROVIDER to its name.
const providers = new Map();
export const registerProvider = provider => providers.set(provider.name, provider);
registerProvider({
  name: 'workers-ai',
  async generate(env, { prompt }) {
    if (!env.AI) return null;
    const out = await env.AI.run(env.IMAGE_MODEL || '@cf/black-forest-labs/flux-1-schnell', { prompt: String(prompt).slice(0, 900), steps: 4 });
    return out?.image && out.image.length <= 1500000 ? out.image : null;
  }
});
registerProvider({ name: 'none', async generate() { return null; } });
export async function renderBackground(env, plan) {
  const provider = providers.get(String(env.IMAGE_PROVIDER || 'workers-ai')) || providers.get('workers-ai');
  return provider.generate(env, { prompt: plan.ai_prompt });
}
