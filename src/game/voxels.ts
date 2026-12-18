import {
  createVolume,
  MAT_CHROME,
  MAT_GLASS,
  MAT_MATTE,
  MAT_SATIN,
  type Color3,
  type Volume,
} from "ply2d";
import type { ItemType, PigId, ResourceType, StructureType } from "./types";

function jitter(c: Color3, x: number, y: number, z: number, amt = 10): Color3 {
  const h = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453;
  const frac = h - Math.floor(h) - 0.5;
  const d = Math.round(frac * amt * 2);
  return [
    Math.max(0, Math.min(255, c[0] + d)),
    Math.max(0, Math.min(255, c[1] + d)),
    Math.max(0, Math.min(255, c[2] + d)),
  ];
}

function buildPigVolume(pigId: PigId): Volume {
  const pink: Color3 = [245, 166, 178];
  const pinkDark: Color3 = [226, 132, 150];
  const snout: Color3 = [252, 186, 198];
  const hoof: Color3 = [72, 54, 52];
  const eye: Color3 = [26, 24, 30];

  const outfitMap: Record<PigId, { main: Color3; trim: Color3 }> = {
    strawington: { main: [216, 68, 62], trim: [246, 212, 92] },
    timber: { main: [58, 108, 186], trim: [245, 186, 46] },
    vonbrick: { main: [138, 48, 72], trim: [52, 108, 212] },
    bacon: { main: [42, 148, 102], trim: [196, 138, 78] },
  };
  const outfit = outfitMap[pigId];

  const v = createVolume(16, 18, 18);

  // Four cute hooves/legs (mirrored X)
  v.fillBox(4, 4, 0, 5, 6, 2, hoof);
  v.fillBox(4, 11, 0, 5, 13, 2, hoof);
  v.fillBox(4, 4, 2, 5, 6, 3, pinkDark);
  v.fillBox(4, 11, 2, 5, 13, 3, pinkDark);

  // Plump pig belly & torso
  v.fillBox(3, 4, 3, 7, 14, 9, pink);
  // Overalls / vest
  v.fillBox(3, 6, 3, 7, 13, 7, outfit.main);
  v.fillBox(4, 6, 7, 5, 8, 9, outfit.main); // straps
  v.set(4, 6, 7, [246, 218, 86], MAT_CHROME); // overall button

  // Round head at front (low y = front/nose)
  v.fillBox(3, 2, 6, 7, 8, 12, pink);
  // Snout jutting forward
  v.fillBox(5, 0, 7, 7, 2, 10, snout);
  v.set(6, 0, 8, [120, 56, 68]); // nostril
  // Eyes
  v.set(4, 2, 10, eye);
  v.set(4, 2, 11, [255, 255, 255]);
  // Cute ears
  v.fillBox(3, 4, 12, 4, 6, 14, pinkDark);

  // Mirror left -> right cleanly before asymmetric details
  v.mirrorX();

  // Curly little tail at back
  v.set(7, 15, 7, pinkDark);
  v.set(8, 15, 8, pinkDark);
  v.set(8, 16, 7, pink);

  // Signature headgear per pig!
  if (pigId === "strawington") {
    // Wide golden straw sunhat + red band
    v.fillCylinder(7.5, 5.5, 13, 13, 6.2, [242, 206, 86]);
    v.fillCylinder(7.5, 5.5, 14, 14, 3.8, [216, 56, 52]);
    v.fillCylinder(7.5, 5.5, 15, 16, 3.2, [248, 218, 104]);
  } else if (pigId === "timber") {
    // Yellow construction hardhat + headlamp
    v.fillCylinder(7.5, 5.5, 13, 13, 4.8, [248, 196, 38], MAT_SATIN);
    v.fillCylinder(7.5, 5.5, 14, 16, 4.0, [252, 208, 56], MAT_SATIN);
    v.fillBox(6, 1, 13, 9, 2, 13, [238, 180, 28], MAT_SATIN); // brim
    v.fillBox(7, 1, 14, 8, 2, 15, [255, 246, 180], MAT_GLASS, true); // headlamp
  } else if (pigId === "vonbrick") {
    // Royal blue beret + golden monocle
    v.fillCylinder(7.5, 5.5, 13, 14, 4.6, [52, 102, 208]);
    v.fillCylinder(8.2, 6.0, 15, 15, 3.8, [64, 118, 224]);
    v.set(8, 6, 16, [36, 74, 160]); // beret stem
    // Golden monocle on right eye
    v.fillBox(10, 1, 9, 12, 1, 11, [244, 204, 62], MAT_CHROME);
    v.set(11, 1, 10, [146, 214, 244], MAT_GLASS);
  } else {
    // Cousin Bacon: green bandana + explorer backpack
    v.fillBox(3, 2, 12, 12, 8, 13, [34, 168, 108]);
    v.fillBox(4, 3, 14, 11, 7, 14, [48, 192, 126]);
    v.fillBox(11, 8, 12, 13, 10, 13, [34, 168, 108]); // bandana knot
    v.fillBox(5, 12, 5, 10, 15, 10, [186, 126, 68]); // backpack
    v.fillBox(6, 14, 7, 9, 15, 8, [234, 198, 86], MAT_CHROME); // buckle
  }

  return v.build({ normals: true, name: `pig_${pigId}` });
}

function buildWolfVolume(mode: "normal" | "inhale" | "pup"): Volume {
  const fur: Color3 = [66, 72, 84];
  const furDark: Color3 = [44, 48, 58];
  const furLight: Color3 = [164, 172, 184];
  const scarf: Color3 = [208, 44, 52];
  const fang: Color3 = [246, 244, 236];
  const eyeGlow: Color3 = [255, 176, 32];

  if (mode === "pup") {
    const v = createVolume(14, 20, 14);
    v.fillBox(4, 4, 0, 5, 6, 3, furDark);
    v.fillBox(4, 12, 0, 5, 14, 3, furDark);
    v.fillBox(3, 4, 3, 6, 14, 8, fur);
    v.fillBox(4, 5, 3, 6, 10, 5, furLight);
    v.fillBox(3, 2, 7, 6, 7, 11, fur);
    v.fillBox(5, 0, 7, 6, 2, 9, furDark); // snout
    v.set(4, 2, 10, eyeGlow, MAT_MATTE, true);
    v.fillBox(3, 4, 11, 4, 6, 13, furDark); // ears
    v.mirrorX();
    v.set(6, 0, 9, [20, 20, 24]); // nose
    v.fillBox(6, 15, 6, 7, 18, 9, fur); // tail
    v.set(6, 18, 9, furLight);
    return v.build({ normals: true, name: "wolf_pup" });
  }

  const puffed = mode === "inhale";
  const v = createVolume(20, 28, 22);

  // Powerful legs
  v.fillBox(5, 5, 0, 7, 8, 5, furDark);
  v.fillBox(5, 16, 0, 7, 19, 5, furDark);
  v.fillBox(5, 4, 0, 7, 6, 1, [30, 32, 38]); // claws

  // Torso (swells hugely when inhaling!)
  if (puffed) {
    v.fillSphere(9.5, 11.5, 10, 7.6, fur);
    v.fillSphere(9.5, 8.5, 8.5, 5.5, furLight);
  } else {
    v.fillBox(4, 6, 5, 9, 19, 13, fur);
    v.fillBox(5, 6, 5, 9, 13, 9, furLight); // silver chest ruff
    v.fillBox(4, 6, 12, 9, 13, 14, furDark); // hunched shoulders
  }

  // Torn red scarf around neck
  v.fillBox(4, 5, 11, 9, 8, 13, scarf);

  // Menacing head + long snout
  if (puffed) {
    v.fillSphere(9.5, 4.5, 14.5, 5.2, fur); // giant puffed cheeks!
    v.fillBox(8, 0, 12, 9, 2, 14, furDark); // pursed blowing lips
  } else {
    v.fillBox(5, 4, 12, 9, 10, 18, fur);
    v.fillBox(7, 0, 12, 9, 4, 15, furDark); // snout
    v.set(7, 1, 12, fang); // sharp fang!
  }

  // Glowing amber eyes + brows
  v.fillBox(5, 4, 15, 6, 4, 16, eyeGlow, MAT_MATTE, true);
  v.fillBox(5, 3, 17, 7, 4, 17, furDark);

  // Tall pointed ears
  v.fillBox(5, 7, 18, 6, 9, 21, furDark);
  v.set(6, 7, 19, [168, 92, 102]); // inner ear

  v.mirrorX();

  // Black nose tip
  v.fillBox(9, 0, 14, 10, 1, 15, [18, 18, 22]);

  // Bushy tail curling up behind
  v.fillBox(8, 20, 9, 11, 24, 13, fur);
  v.fillBox(8, 23, 12, 11, 26, 16, furDark);
  v.fillBox(9, 25, 15, 10, 27, 17, furLight);

  // Trailing scarf tail
  v.fillBox(13, 8, 10, 15, 13, 12, scarf);

  return v.build({ normals: true, name: `wolf_${mode}` });
}

function buildHouseTier(tier: number): Volume {
  const w = 30;
  const l = 30;
  const h = tier >= 5 ? 36 : tier >= 4 ? 32 : 28;
  const v = createVolume(w, l, h);

  // Stone / dirt foundation pad
  const padColor: Color3 =
    tier >= 4 ? [112, 118, 128] : tier >= 3 ? [148, 142, 132] : [164, 142, 106];
  v.fillBox(2, 2, 0, w - 3, l - 3, 1, padColor);

  const wallMin = 5;
  const wallMax = 24;
  const wallH = tier >= 4 ? 16 : 14;

  // Base wall color & style by tier
  if (tier === 1) {
    // Tier 1: Wobbling Straw Shack
    v.fillBox(wallMin, wallMin, 2, wallMax, wallMax, wallH, [224, 186, 82]);
    // Wooden corner posts
    for (const cx of [wallMin, wallMax]) {
      for (const cy of [wallMin, wallMax]) {
        v.fillBox(cx, cy, 2, cx, cy, wallH, [132, 88, 48]);
      }
    }
    // Crooked thatched roof pyramid
    for (let z = 0; z < 10; z++) {
      const inset = Math.floor(z * 0.9);
      const tilt = z > 5 ? 1 : 0;
      v.fillBox(
        3 + inset + tilt,
        3 + inset,
        wallH + 1 + z,
        w - 4 - inset + tilt,
        l - 4 - inset,
        wallH + 1 + z,
        z % 2 === 0 ? [242, 206, 94] : [214, 174, 68],
      );
    }
  } else if (tier === 2) {
    // Tier 2: Stick & Plank Cabin
    v.fillBox(wallMin, wallMin, 2, wallMax, wallMax, wallH, [166, 112, 64]);
    // Log corner overhangs
    for (let z = 2; z <= wallH; z += 2) {
      v.fillBox(wallMin - 1, wallMin, z, wallMax + 1, wallMin, z, [136, 86, 44]);
      v.fillBox(wallMin - 1, wallMax, z, wallMax + 1, wallMax, z, [136, 86, 44]);
      v.fillBox(wallMin, wallMin - 1, z, wallMin, wallMax + 1, z, [146, 94, 48]);
      v.fillBox(wallMax, wallMin - 1, z, wallMax, wallMax + 1, z, [146, 94, 48]);
    }
    // Pitched pine gable roof
    for (let z = 0; z < 11; z++) {
      const inset = z;
      v.fillBox(
        3 + inset,
        3,
        wallH + 1 + z,
        w - 4 - inset,
        l - 4,
        wallH + 1 + z,
        z % 2 === 0 ? [84, 116, 74] : [68, 98, 60],
      );
    }
  } else if (tier === 3) {
    // Tier 3: Red Brick Cottage
    v.fillBox(wallMin, wallMin, 2, wallMax, wallMax, wallH, [186, 74, 58]);
    // Brick mortar pattern
    v.recolor((x, y, z, s) => {
      if (z >= 2 && z <= wallH && (x === wallMin || x === wallMax || y === wallMin || y === wallMax)) {
        if (z % 3 === 0 || (x + y + Math.floor(z / 3) * 2) % 4 === 0) {
          return { color: [218, 206, 192] };
        }
        return { color: jitter(s.color, x, y, z, 14) };
      }
      return undefined;
    });
    // Slate blue-grey tiled roof
    for (let z = 0; z < 11; z++) {
      const inset = z;
      v.fillBox(
        3 + inset,
        3,
        wallH + 1 + z,
        w - 4 - inset,
        l - 4,
        wallH + 1 + z,
        z % 2 === 0 ? [72, 84, 108] : [58, 68, 92],
      );
    }
    // Brick chimney!
    v.fillBox(19, 17, wallH + 2, 23, 21, h - 1, [166, 62, 48]);
    v.fillBox(18, 16, h - 2, 24, 22, h - 1, [120, 114, 110]);
  } else if (tier === 4) {
    // Tier 4: Iron-Clad Pork Fortress
    v.fillBox(wallMin, wallMin, 2, wallMax, wallMax, wallH, [164, 68, 56]);
    // Steel corner towers & iron bands
    for (const [cx, cy] of [
      [wallMin - 1, wallMin - 1],
      [wallMax - 2, wallMin - 1],
      [wallMin - 1, wallMax - 2],
      [wallMax - 2, wallMax - 2],
    ]) {
      v.fillBox(cx, cy, 2, cx + 3, cy + 3, wallH + 4, [132, 142, 158], MAT_CHROME);
    }
    // Horizontal iron band
    v.fillBox(wallMin - 1, wallMin - 1, 9, wallMax + 1, wallMax + 1, 10, [104, 114, 130], MAT_CHROME);
    // Battlements
    for (let i = wallMin; i <= wallMax; i += 4) {
      v.fillBox(i, wallMin - 1, wallH + 1, i + 1, wallMin, wallH + 3, [142, 150, 164], MAT_CHROME);
      v.fillBox(i, wallMax, wallH + 1, i + 1, wallMax + 1, wallH + 3, [142, 150, 164], MAT_CHROME);
      v.fillBox(wallMin - 1, i, wallH + 1, wallMin, i + 1, wallH + 3, [142, 150, 164], MAT_CHROME);
      v.fillBox(wallMax, i, wallH + 1, wallMax + 1, i + 1, wallH + 3, [142, 150, 164], MAT_CHROME);
    }
    // Inner armored roof + chimney
    v.fillBox(7, 7, wallH + 1, 22, 22, wallH + 5, [62, 74, 96]);
    v.fillBox(19, 17, wallH + 4, 23, 21, h - 1, [98, 106, 120], MAT_CHROME);
    // Glowing corner lanterns
    v.set(wallMin - 1, wallMin - 1, wallH + 5, [255, 224, 110], MAT_GLASS, true);
    v.set(wallMax + 1, wallMin - 1, wallH + 5, [255, 224, 110], MAT_GLASS, true);
  } else {
    // Tier 5: Grand Bacon Citadel!
    v.fillBox(wallMin, wallMin, 2, wallMax, wallMax, wallH, [182, 68, 58]);
    // Marble & gold-trimmed corner towers
    for (const [cx, cy] of [
      [wallMin - 1, wallMin - 1],
      [wallMax - 2, wallMin - 1],
      [wallMin - 1, wallMax - 2],
      [wallMax - 2, wallMax - 2],
    ]) {
      v.fillBox(cx, cy, 2, cx + 3, cy + 3, wallH + 5, [224, 218, 206]);
      v.fillBox(cx, cy, wallH + 6, cx + 3, cy + 3, wallH + 7, [246, 204, 58], MAT_CHROME);
    }
    // Royal golden spire keep
    v.fillBox(8, 8, wallH + 1, 21, 21, wallH + 8, [64, 78, 118]);
    for (let z = 0; z < 9; z++) {
      const ins = Math.floor(z * 0.75);
      v.fillBox(
        8 + ins,
        8 + ins,
        wallH + 9 + z,
        21 - ins,
        21 - ins,
        wallH + 9 + z,
        z % 2 === 0 ? [246, 206, 64] : [224, 174, 38],
        MAT_CHROME,
      );
    }
    // Pink Pig Flag at the very top!
    v.fillBox(14, 14, h - 5, 15, 15, h - 1, [245, 166, 178], MAT_MATTE, true);
    v.fillBox(16, 14, h - 4, 19, 15, h - 2, [245, 166, 178]);
  }

  // Front door (at y = wallMin)
  const doorColor: Color3 =
    tier >= 4 ? [84, 92, 108] : tier >= 2 ? [116, 72, 38] : [142, 96, 52];
  v.fillBox(12, wallMin - 1, 2, 17, wallMin, 10, doorColor, tier >= 4 ? MAT_CHROME : MAT_MATTE);
  v.set(16, wallMin - 1, 6, [248, 212, 74], MAT_CHROME); // doorknob

  // Cozy glowing windows on sides & front
  const winGlow: Color3 = [255, 224, 128];
  v.fillBox(7, wallMin - 1, 7, 10, wallMin, 10, winGlow, MAT_GLASS, true);
  v.fillBox(19, wallMin - 1, 7, 22, wallMin, 10, winGlow, MAT_GLASS, true);
  v.fillBox(wallMin - 1, 12, 7, wallMin, 17, 10, winGlow, MAT_GLASS, true);
  v.fillBox(wallMax, 12, 7, wallMax + 1, 17, 10, winGlow, MAT_GLASS, true);

  return v.build({ normals: true, name: `house_tier_${tier}` });
}

function buildResourceVolume(type: ResourceType): Volume {
  switch (type) {
    case "straw": {
      const v = createVolume(14, 14, 13);
      v.fillCylinder(6.5, 6.5, 0, 5, 5.8, [238, 198, 76]);
      v.fillCylinder(6.5, 6.5, 6, 9, 4.6, [246, 212, 94]);
      v.fillCylinder(6.5, 6.5, 10, 12, 2.8, [232, 192, 68]);
      // Red twine band around middle
      v.fillCylinder(6.5, 6.5, 4, 4, 6.0, [204, 58, 52]);
      v.recolor((x, y, z, s) => ({ color: jitter(s.color, x, y, z, 12) }));
      return v.build({ normals: true, name: "res_straw" });
    }
    case "wood": {
      const v = createVolume(16, 16, 24);
      // Trunk
      v.fillCylinder(7.5, 7.5, 0, 7, 2.2, [122, 78, 46]);
      // 3 tiered lush pine layers
      v.fillCylinder(7.5, 7.5, 6, 10, 6.5, [46, 126, 68]);
      v.fillCylinder(7.5, 7.5, 11, 15, 5.0, [58, 148, 78]);
      v.fillCylinder(7.5, 7.5, 16, 20, 3.4, [72, 166, 88]);
      v.fillCylinder(7.5, 7.5, 21, 23, 1.6, [92, 184, 102]);
      v.recolor((x, y, z, s) => ({ color: jitter(s.color, x, y, z, 10) }));
      return v.build({ normals: true, name: "res_wood" });
    }
    case "brick": {
      const v = createVolume(16, 16, 13);
      // Clay mound + neat stack of red bricks
      v.fillBox(1, 2, 0, 14, 13, 3, [166, 116, 82]);
      v.fillBox(2, 3, 4, 12, 12, 7, [186, 76, 56]);
      v.fillBox(4, 4, 8, 11, 10, 11, [198, 84, 62]);
      // Mortar stripes
      v.recolor((x, y, z, s) => {
        if (z >= 4 && (z === 6 || z === 9)) return { color: [224, 212, 198] };
        return { color: jitter(s.color, x, y, z, 10) };
      });
      return v.build({ normals: true, name: "res_brick" });
    }
    case "iron": {
      const v = createVolume(14, 14, 13);
      v.fillSphere(6.5, 6.5, 4.5, 5.8, [96, 102, 114]);
      v.fillSphere(9, 5, 7, 3.6, [84, 90, 102]);
      // Gleaming iron ore veins
      v.fillBox(3, 3, 5, 5, 5, 7, [202, 216, 236], MAT_CHROME);
      v.fillBox(8, 7, 6, 10, 9, 9, [202, 216, 236], MAT_CHROME);
      v.fillBox(5, 8, 3, 7, 10, 5, [182, 198, 224], MAT_CHROME);
      return v.build({ normals: true, name: "res_iron" });
    }
    default: {
      const _exhaustive: never = type;
      return _exhaustive;
    }
  }
}

function buildStructureVolume(type: StructureType): Volume {
  switch (type) {
    case "mud_trap": {
      const v = createVolume(18, 18, 6);
      v.fillCylinder(8.5, 8.5, 0, 1, 7.8, [92, 62, 38], MAT_SATIN);
      v.fillCylinder(8.5, 8.5, 1, 2, 5.8, [114, 78, 46], MAT_SATIN);
      // Mud bubbles
      v.fillSphere(6, 6, 2.5, 1.5, [132, 92, 54], MAT_SATIN);
      v.fillSphere(11, 10, 2.5, 1.3, [132, 92, 54], MAT_SATIN);
      // Corner warning stake
      v.fillBox(2, 2, 0, 3, 3, 5, [166, 112, 62]);
      v.fillBox(1, 2, 4, 4, 3, 5, [238, 196, 52]);
      return v.build({ normals: true, name: "struct_mud_trap" });
    }
    case "acorn_catapult": {
      const v = createVolume(14, 16, 15);
      // Wooden wheeled base
      v.fillBox(2, 2, 1, 11, 13, 3, [146, 98, 52]);
      v.fillBox(1, 3, 0, 2, 6, 3, [76, 52, 34]);
      v.fillBox(11, 3, 0, 12, 6, 3, [76, 52, 34]);
      v.fillBox(1, 10, 0, 2, 13, 3, [76, 52, 34]);
      v.fillBox(11, 10, 0, 12, 13, 3, [76, 52, 34]);
      // Side A-frame
      v.fillBox(3, 5, 4, 4, 10, 9, [126, 82, 42]);
      v.fillBox(9, 5, 4, 10, 10, 9, [126, 82, 42]);
      v.fillBox(3, 7, 8, 10, 8, 9, [164, 112, 62]);
      // Throwing arm + cup + loaded acorn
      v.fillBox(6, 4, 7, 7, 13, 9, [178, 128, 72]);
      v.fillBox(5, 11, 10, 8, 14, 11, [118, 74, 38]);
      v.fillSphere(6.5, 12.5, 12.5, 2.2, [156, 102, 52]);
      v.fillBox(5, 11, 13, 8, 14, 14, [96, 62, 32]);
      return v.build({ normals: true, name: "struct_acorn_catapult" });
    }
    case "pepper_cannon": {
      const v = createVolume(14, 16, 16);
      // Red chili tripod stand
      v.fillCylinder(6.5, 7.5, 0, 4, 5.2, [118, 74, 44]);
      // Big red pepper cannon barrel pointing toward -y
      v.fillCylinder(6.5, 7.5, 5, 11, 4.4, [212, 46, 42], MAT_SATIN);
      v.fillBox(4, 1, 6, 9, 8, 11, [224, 54, 46], MAT_SATIN);
      // Metallic fan blades / nozzle ring
      v.fillBox(3, 0, 5, 10, 2, 12, [164, 174, 190], MAT_CHROME);
      v.fillBox(5, 0, 7, 8, 1, 10, [255, 124, 32], MAT_MATTE, true); // spicy glow!
      // Green chili stem on top
      v.fillBox(6, 7, 12, 7, 9, 15, [52, 168, 72]);
      return v.build({ normals: true, name: "struct_pepper_cannon" });
    }
    case "soup_cauldron": {
      const v = createVolume(14, 14, 14);
      // Glowing campfire embers beneath
      v.fillCylinder(6.5, 6.5, 0, 2, 5.0, [246, 116, 32], MAT_MATTE, true);
      v.fillCylinder(6.5, 6.5, 0, 1, 6.0, [88, 62, 46]);
      // Cast-iron cauldron pot
      v.fillCylinder(6.5, 6.5, 3, 10, 5.4, [52, 58, 68], MAT_CHROME);
      v.fillCylinder(6.5, 6.5, 11, 12, 4.8, [68, 74, 86], MAT_CHROME);
      // Bubbly glowing turnip soup inside!
      v.fillCylinder(6.5, 6.5, 11, 12, 3.8, [126, 232, 134], MAT_GLASS, true);
      v.set(5, 6, 13, [196, 255, 172], MAT_MATTE, true);
      v.set(8, 8, 13, [255, 226, 112], MAT_MATTE, true);
      return v.build({ normals: true, name: "struct_soup_cauldron" });
    }
    case "decoy_pig": {
      const v = createVolume(14, 10, 16);
      // Wooden base stand + rear prop stick
      v.fillBox(3, 2, 0, 10, 8, 1, [146, 98, 52]);
      v.fillBox(6, 5, 1, 7, 8, 9, [132, 86, 44]); // diagonal brace
      // Flat corrugated cardboard pig cutout!
      const cb: Color3 = [212, 172, 118];
      v.fillBox(3, 3, 2, 10, 4, 13, cb);
      v.fillBox(2, 3, 12, 4, 4, 15, cb); // cardboard ears
      v.fillBox(9, 3, 12, 11, 4, 15, cb);
      // Painted pink pig face on front of cardboard
      v.fillBox(4, 2, 4, 9, 2, 12, [248, 172, 186]);
      v.set(5, 2, 10, [26, 26, 32]); // googly eye
      v.set(8, 2, 10, [26, 26, 32]);
      v.fillBox(6, 2, 7, 7, 2, 8, [224, 118, 138]); // painted snout
      return v.build({ normals: true, name: "struct_decoy_pig" });
    }
    default: {
      const _exhaustive: never = type;
      return _exhaustive;
    }
  }
}

function buildItemVolume(type: ItemType): Volume {
  switch (type) {
    case "golden_truffle": {
      const v = createVolume(10, 10, 10);
      v.fillCylinder(4.5, 4.5, 0, 3, 2.2, [224, 178, 56]);
      v.fillSphere(4.5, 4.5, 6.2, 3.8, [255, 214, 54], MAT_CHROME, true);
      return v.build({ normals: true, name: "item_golden_truffle" });
    }
    case "espresso_slop": {
      const v = createVolume(10, 10, 11);
      v.fillCylinder(4.5, 4.5, 0, 7, 3.4, [242, 236, 224], MAT_SATIN);
      v.fillCylinder(4.5, 4.5, 6, 8, 2.6, [92, 52, 28]);
      v.fillBox(8, 4, 2, 9, 5, 6, [242, 236, 224]); // mug handle
      v.set(4, 4, 9, [255, 236, 170], MAT_MATTE, true); // steam
      return v.build({ normals: true, name: "item_espresso" });
    }
    case "chili_pepper": {
      const v = createVolume(10, 12, 10);
      v.fillBox(4, 2, 2, 6, 9, 5, [232, 38, 34], MAT_SATIN, true);
      v.fillBox(4, 1, 3, 6, 3, 4, [255, 92, 42], MAT_SATIN, true);
      v.fillBox(4, 9, 5, 6, 10, 8, [52, 172, 68]); // green stem
      return v.build({ normals: true, name: "item_chili" });
    }
    case "duct_tape": {
      const v = createVolume(10, 10, 8);
      v.fillCylinder(4.5, 4.5, 0, 6, 4.2, [172, 182, 196], MAT_CHROME);
      v.fillCylinder(4.5, 4.5, 0, 6, 2.0, [96, 68, 48]); // cardboard core
      return v.build({ normals: true, name: "item_duct_tape" });
    }
    case "whoopee_cushion": {
      const v = createVolume(12, 12, 6);
      v.fillCylinder(5.5, 5.5, 0, 4, 4.8, [238, 72, 148], MAT_SATIN);
      v.fillBox(4, 0, 1, 7, 2, 3, [218, 52, 128]); // nozzle!
      return v.build({ normals: true, name: "item_whoopee" });
    }
    default: {
      const _exhaustive: never = type;
      return _exhaustive;
    }
  }
}

function buildCrateVolume(): Volume {
  const v = createVolume(12, 12, 12);
  v.fillBox(1, 1, 0, 10, 10, 10, [186, 132, 72]);
  // Wooden frame edges
  v.fillBox(0, 0, 0, 11, 1, 11, [142, 92, 46]);
  v.fillBox(0, 10, 0, 11, 11, 11, [142, 92, 46]);
  v.fillBox(0, 0, 0, 1, 11, 11, [142, 92, 46]);
  v.fillBox(10, 0, 0, 11, 11, 11, [142, 92, 46]);
  // Glowing golden ribbon band
  v.fillBox(5, 0, 0, 6, 11, 11, [252, 206, 56], MAT_CHROME, true);
  v.fillBox(0, 5, 0, 11, 6, 11, [252, 206, 56], MAT_CHROME, true);
  return v.build({ normals: true, name: "mystery_crate" });
}

function buildProjectileVolume(kind: "acorn" | "pepper" | "soup" | "chili"): Volume {
  const v = createVolume(6, 6, 6);
  if (kind === "acorn") {
    v.fillSphere(2.5, 2.5, 2.5, 2.3, [156, 102, 52]);
    v.fillBox(1, 1, 4, 4, 4, 5, [92, 58, 30]);
  } else if (kind === "pepper" || kind === "chili") {
    v.fillSphere(2.5, 2.5, 2.5, 2.4, [242, 66, 36], MAT_SATIN, true);
  } else {
    v.fillSphere(2.5, 2.5, 2.5, 2.4, [132, 238, 138], MAT_GLASS, true);
  }
  return v.build({ normals: true, name: `proj_${kind}` });
}

function buildFlowerVolume(hue: number): Volume {
  const petals: Color3[] = [
    [252, 214, 72],
    [248, 118, 152],
    [138, 192, 252],
    [252, 248, 236],
  ];
  const col = petals[hue % petals.length];
  const v = createVolume(6, 6, 6);
  v.fillBox(2, 2, 0, 3, 3, 3, [64, 152, 74]);
  v.fillBox(1, 1, 4, 4, 4, 5, col);
  v.set(2, 2, 5, [255, 224, 62]);
  return v.build({ normals: true, name: `flower_${hue}` });
}

export interface VoxelCatalog {
  pigs: Record<PigId, Volume>;
  wolfNormal: Volume;
  wolfInhale: Volume;
  wolfPup: Volume;
  houses: Volume[]; // index 0..4 => tier 1..5
  resources: Record<ResourceType, Volume>;
  structures: Record<StructureType, Volume>;
  items: Record<ItemType, Volume>;
  mysteryCrate: Volume;
  projectiles: Record<"acorn" | "pepper" | "soup" | "chili", Volume>;
  flowers: Volume[];
}

let cachedCatalog: VoxelCatalog | null = null;

export function getVoxelCatalog(): VoxelCatalog {
  if (cachedCatalog) return cachedCatalog;
  cachedCatalog = {
    pigs: {
      strawington: buildPigVolume("strawington"),
      timber: buildPigVolume("timber"),
      vonbrick: buildPigVolume("vonbrick"),
      bacon: buildPigVolume("bacon"),
    },
    wolfNormal: buildWolfVolume("normal"),
    wolfInhale: buildWolfVolume("inhale"),
    wolfPup: buildWolfVolume("pup"),
    houses: [1, 2, 3, 4, 5].map((t) => buildHouseTier(t)),
    resources: {
      straw: buildResourceVolume("straw"),
      wood: buildResourceVolume("wood"),
      brick: buildResourceVolume("brick"),
      iron: buildResourceVolume("iron"),
    },
    structures: {
      mud_trap: buildStructureVolume("mud_trap"),
      acorn_catapult: buildStructureVolume("acorn_catapult"),
      pepper_cannon: buildStructureVolume("pepper_cannon"),
      soup_cauldron: buildStructureVolume("soup_cauldron"),
      decoy_pig: buildStructureVolume("decoy_pig"),
    },
    items: {
      espresso_slop: buildItemVolume("espresso_slop"),
      chili_pepper: buildItemVolume("chili_pepper"),
      duct_tape: buildItemVolume("duct_tape"),
      golden_truffle: buildItemVolume("golden_truffle"),
      whoopee_cushion: buildItemVolume("whoopee_cushion"),
    },
    mysteryCrate: buildCrateVolume(),
    projectiles: {
      acorn: buildProjectileVolume("acorn"),
      pepper: buildProjectileVolume("pepper"),
      soup: buildProjectileVolume("soup"),
      chili: buildProjectileVolume("chili"),
    },
    flowers: [0, 1, 2, 3].map((i) => buildFlowerVolume(i)),
  };
  return cachedCatalog;
}
