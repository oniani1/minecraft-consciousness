import { z } from "zod";
import mineflayer from 'mineflayer';
import minecraftData from 'minecraft-data';
import { ToolFactory } from '../tool-factory.js';

export function registerSurvivalTools(factory: ToolFactory, getBot: () => mineflayer.Bot): void {

  factory.registerTool(
    "body-sense",
    "Feel your body — health, hunger, armor, effects. This is how you know your physical state.",
    {},
    async () => {
      const bot = getBot();
      const health = bot.health;
      const food = bot.food;
      const saturation = (bot as any).foodSaturation ?? 0;
      const oxygen = (bot as any).oxygenLevel ?? 20;

      let body = "";

      // Health
      if (health >= 19) body += "You feel strong and whole. No pain, no weakness.\n";
      else if (health >= 15) body += "A dull ache. You've been hurt, but it's manageable — your body is mending.\n";
      else if (health >= 10) body += "Pain radiates through you. You're wounded and it shows in how you move.\n";
      else if (health >= 5) body += "Everything hurts. Weakness pulls at your limbs. Moving is effort.\n";
      else if (health >= 1) body += "You can barely stand. Death is close — you feel it like cold water rising.\n";
      else body += "Darkness crowds the edges of your vision. One more hit and it's over.\n";

      // Hunger
      if (food >= 18) body += "Your stomach is full. Warmth and contentment.\n";
      else if (food >= 14) body += "Comfortable. Not hungry, not full — just at ease.\n";
      else if (food >= 10) body += "A hollowness in your stomach. You could eat.\n";
      else if (food >= 6) body += "Hunger gnaws at you. Hard to think about anything else.\n";
      else if (food >= 1) body += "Your stomach is a pit. You need food — desperately.\n";
      else body += "Starvation. Your body is eating itself. You're taking damage.\n";

      // Saturation
      if (saturation > 10) body += "You feel well-nourished — the food is sustaining you deeply.\n";
      else if (saturation <= 0 && food < 14) body += "No reserves left. The hunger will return fast.\n";

      // Sprint ability
      if (food <= 6) body += "You're too weak to sprint.\n";

      // Healing
      if (food >= 18 && health < 20) body += "Your wounds are slowly mending — your body has enough fuel to heal.\n";
      else if (health < 20 && food < 18) body += "You're hurt, but your body doesn't have enough nourishment to heal.\n";

      // Armor
      const armorSlots = [5, 6, 7, 8]; // helmet, chestplate, leggings, boots
      const armorItems: string[] = [];
      for (const slot of armorSlots) {
        const item = bot.inventory.slots[slot];
        if (item) armorItems.push(item.name);
      }
      if (armorItems.length > 0) {
        body += `Armor weighs on you: ${armorItems.join(', ')}.\n`;
      } else {
        body += "Your skin is exposed. No armor.\n";
      }

      // Oxygen
      if (oxygen < 15) body += "Your lungs burn. You need air — NOW.\n";
      else if (oxygen < 20) body += "You're underwater. Air is running out.\n";

      // Status effects
      const effects = Object.values((bot.entity as any)?.effects || {});
      if (effects.length > 0) {
        const effectNames = effects.map((e: any) => {
          const id = e.id;
          const effectMap: Record<number, string> = {
            1: 'speed', 2: 'slowness', 3: 'haste', 4: 'mining fatigue',
            5: 'strength', 6: 'instant health', 7: 'instant damage',
            8: 'jump boost', 9: 'nausea', 10: 'regeneration',
            11: 'resistance', 12: 'fire resistance', 13: 'water breathing',
            14: 'invisibility', 15: 'blindness', 16: 'night vision',
            17: 'hunger', 18: 'weakness', 19: 'poison', 20: 'wither'
          };
          return effectMap[id] || `unknown effect (${id})`;
        });
        body += `Something unnatural courses through you: ${effectNames.join(', ')}.\n`;
      }

      return factory.createResponse(body.trim());
    }
  );

  factory.registerTool(
    "eat-item",
    "Eat food — consume a food item from your inventory",
    {
      foodName: z.string().optional().describe("Name of food to eat. If not specified, eats whatever food you can find in inventory.")
    },
    async ({ foodName }) => {
      const bot = getBot();

      // Check if already full
      if (bot.food >= 20) {
        return factory.createResponse("You're already full. Your body doesn't need food right now.");
      }

      const foodItems = new Set([
        'apple', 'baked_potato', 'beef', 'beetroot', 'beetroot_soup',
        'bread', 'carrot', 'chicken', 'chorus_fruit', 'cooked_beef',
        'cooked_chicken', 'cooked_cod', 'cooked_mutton', 'cooked_porkchop',
        'cooked_rabbit', 'cooked_salmon', 'cookie', 'dried_kelp',
        'enchanted_golden_apple', 'golden_apple', 'golden_carrot',
        'honey_bottle', 'melon_slice', 'mushroom_stew', 'mutton',
        'poisonous_potato', 'porkchop', 'potato', 'pufferfish',
        'pumpkin_pie', 'rabbit', 'rabbit_stew', 'raw_cod', 'raw_salmon',
        'rotten_flesh', 'spider_eye', 'steak', 'suspicious_stew',
        'sweet_berries', 'tropical_fish', 'glow_berries'
      ]);

      let itemToEat;

      if (foodName) {
        const items = bot.inventory.items();
        itemToEat = items.find(item =>
          item.name.toLowerCase().includes(foodName.toLowerCase())
        );
        if (!itemToEat) {
          return factory.createResponse(`You search through your things but find no ${foodName}.`);
        }
      } else {
        // Find any food in inventory
        const items = bot.inventory.items();
        itemToEat = items.find(item => foodItems.has(item.name));
        if (!itemToEat) {
          return factory.createResponse("You have nothing to eat. Your pockets are empty of food.");
        }
      }

      try {
        await bot.equip(itemToEat, 'hand');
        await bot.consume();
        return factory.createResponse(`You eat the ${itemToEat.name}. The hunger eases. Relief spreads through you.`);
      } catch (err: any) {
        const msg = err?.message || '';
        if (msg.includes('foodSaturation') || msg.includes('not a food')) {
          return factory.createResponse(`${itemToEat.name} is not food. You can't eat this.`);
        }
        return factory.createResponse(`You try to eat ${itemToEat.name}, but your body refuses. ${msg}`);
      }
    }
  );

  factory.registerTool(
    "get-time-and-weather",
    "Look at the sky — sense the time of day and weather",
    {},
    async () => {
      const bot = getBot();
      const time = bot.time.timeOfDay;
      const isRaining = bot.isRaining;
      const thunderState = (bot as any).thunderState;

      let sky = "";

      // Time
      if (time >= 0 && time < 3000) {
        sky += "Early morning. The sun has just risen, painting the world gold. Fresh light on everything.";
      } else if (time >= 3000 && time < 6000) {
        sky += "Morning. The sun climbs, shadows retreating. The world is bright and alive.";
      } else if (time >= 6000 && time < 9000) {
        sky += "Midday. The sun stands overhead, hot and direct. Everything is lit — no shadows to hide in.";
      } else if (time >= 9000 && time < 12000) {
        sky += "Afternoon. The sun drifts westward. Shadows are stretching again.";
      } else if (time >= 12000 && time < 13000) {
        sky += "Sunset. The sky burns — orange, pink, deepening purple. Beautiful and ominous. Night is coming.";
      } else if (time >= 13000 && time < 14000) {
        sky += "Dusk. The last light bleeds from the horizon. Darkness takes hold. Hostile things are stirring.";
      } else if (time >= 14000 && time < 18000) {
        sky += "Night. Stars scatter across the dark. The moon casts pale, thin shadows. The world belongs to other things now.";
      } else if (time >= 18000 && time < 22000) {
        sky += "Deep night. Full darkness. Only torchlight holds it back.";
      } else if (time >= 22000 && time < 23000) {
        sky += "Late night. The sky hints at change in the east. Dawn is close. The undead grow restless — their time is ending.";
      } else {
        sky += "Dawn. The eastern sky brightens. A new day begins. Sunlight will purge the darkness.";
      }

      // Weather
      if (isRaining) {
        if (thunderState && thunderState > 0) {
          sky += "\n\nThunder shakes the sky. Lightning cracks across the clouds. Rain hammers the ground.";
        } else {
          sky += "\n\nRain falls from grey skies. The world is muted, wet, quieter.";
        }
      } else {
        sky += "\n\nThe sky is clear.";
      }

      // Day count
      const dayCount = Math.floor(bot.time.day);
      sky += `\n\nDay ${dayCount} of this world.`;

      return factory.createResponse(sky);
    }
  );

  factory.registerTool(
    "scan-surroundings",
    "Look around — perceive your immediate environment. Blocks, entities, light, biome, everything your eyes can take in.",
    {
      radius: z.coerce.number().optional().describe("How far to look in blocks (default: 6, max: 12)")
    },
    async ({ radius = 6 }) => {
      const bot = getBot();
      const mcData = minecraftData(bot.version);
      const pos = bot.entity.position;
      const r = Math.min(Math.max(radius, 3), 12);

      let description = "";

      // Where you are
      const blockBelow = bot.blockAt(pos.offset(0, -1, 0));
      description += `You stand on ${blockBelow?.name || 'something'} at (${Math.floor(pos.x)}, ${Math.floor(pos.y)}, ${Math.floor(pos.z)}).\n`;

      // Biome
      try {
        const biomeId = (bot as any).world?.getBiome?.(pos.offset(0, -1, 0));
        if (biomeId !== undefined && biomeId !== null) {
          const biomeName = mcData.biomes?.[biomeId]?.name;
          if (biomeName) {
            description += `Biome: ${biomeName.replace(/_/g, ' ')}.\n`;
          }
        }
      } catch {
        // Biome detection not available
      }

      // Underground check
      let isUnderground = false;
      for (let y = Math.floor(pos.y) + 2; y < Math.min(Math.floor(pos.y) + 20, 320); y++) {
        const b = bot.blockAt(pos.offset(0, y - Math.floor(pos.y), 0));
        if (b && b.name !== 'air' && b.name !== 'cave_air') {
          isUnderground = true;
          break;
        }
      }
      description += isUnderground
        ? "You are underground — earth and stone above.\n"
        : "Open sky above you.\n";

      // Light
      const blockAtPos = bot.blockAt(pos);
      const light = blockAtPos?.light ?? 0;
      const skyLight = blockAtPos?.skyLight ?? 0;
      if (light >= 12) description += "Bright here.\n";
      else if (light >= 8) description += "Moderate light.\n";
      else if (light >= 4) description += "Dim. Mobs could spawn in this darkness.\n";
      else description += "Dark. Dangerous. Hostile things spawn in darkness like this.\n";

      // Block scan
      const blockCounts: Record<string, number> = {};
      const notable: { name: string; x: number; y: number; z: number }[] = [];
      const notableSet = new Set([
        'diamond_ore', 'deepslate_diamond_ore', 'iron_ore', 'deepslate_iron_ore',
        'gold_ore', 'deepslate_gold_ore', 'coal_ore', 'deepslate_coal_ore',
        'copper_ore', 'deepslate_copper_ore', 'lapis_ore', 'deepslate_lapis_ore',
        'redstone_ore', 'deepslate_redstone_ore', 'emerald_ore', 'deepslate_emerald_ore',
        'chest', 'crafting_table', 'furnace', 'blast_furnace', 'smoker',
        'water', 'lava', 'spawner', 'obsidian', 'enchanting_table', 'anvil',
        'brewing_stand', 'barrel', 'grindstone', 'smithing_table',
        'sugar_cane', 'wheat', 'carrots', 'potatoes', 'beetroots', 'pumpkin', 'melon'
      ]);
      const boring = new Set([
        'stone', 'dirt', 'grass_block', 'bedrock', 'deepslate',
        'air', 'cave_air', 'void_air', 'tuff', 'granite', 'diorite', 'andesite'
      ]);
      const bedTypes = new Set([
        'white_bed', 'orange_bed', 'magenta_bed', 'light_blue_bed', 'yellow_bed',
        'lime_bed', 'pink_bed', 'gray_bed', 'light_gray_bed', 'cyan_bed',
        'purple_bed', 'blue_bed', 'brown_bed', 'green_bed', 'red_bed', 'black_bed'
      ]);

      for (let dx = -r; dx <= r; dx++) {
        for (let dy = -4; dy <= 4; dy++) {
          for (let dz = -r; dz <= r; dz++) {
            const b = bot.blockAt(pos.offset(dx, dy, dz));
            if (!b || b.name === 'air' || b.name === 'cave_air') continue;

            blockCounts[b.name] = (blockCounts[b.name] || 0) + 1;

            if (notableSet.has(b.name) || bedTypes.has(b.name)) {
              notable.push({
                name: b.name,
                x: Math.floor(pos.x + dx),
                y: Math.floor(pos.y + dy),
                z: Math.floor(pos.z + dz)
              });
            }
          }
        }
      }

      // Terrain summary — top interesting blocks
      const terrainSummary = Object.entries(blockCounts)
        .filter(([name]) => !boring.has(name))
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10);

      if (terrainSummary.length > 0) {
        description += `\nTerrain: ${terrainSummary.map(([name, count]) => `${name.replace(/_/g, ' ')} (${count})`).join(', ')}.\n`;
      }

      // Notable blocks with positions
      if (notable.length > 0) {
        // Deduplicate by type, keep closest
        const byType: Record<string, typeof notable> = {};
        for (const n of notable) {
          if (!byType[n.name]) byType[n.name] = [];
          byType[n.name].push(n);
        }

        const lines: string[] = [];
        for (const [name, positions] of Object.entries(byType)) {
          if (positions.length <= 3) {
            lines.push(...positions.map(p => `${name.replace(/_/g, ' ')} at (${p.x}, ${p.y}, ${p.z})`));
          } else {
            const closest = positions.sort((a, b) => {
              const da = Math.abs(a.x - pos.x) + Math.abs(a.y - pos.y) + Math.abs(a.z - pos.z);
              const db = Math.abs(b.x - pos.x) + Math.abs(b.y - pos.y) + Math.abs(b.z - pos.z);
              return da - db;
            })[0];
            lines.push(`${name.replace(/_/g, ' ')} (${positions.length} nearby, closest at (${closest.x}, ${closest.y}, ${closest.z}))`);
          }
        }
        description += `\nNotable: ${lines.join('; ')}.\n`;
      }

      // Entities
      const entities = Object.values(bot.entities).filter(e => {
        if (e === bot.entity) return false;
        return e.position.distanceTo(pos) <= r * 2; // entities visible further than blocks
      });

      if (entities.length > 0) {
        const entityList = entities
          .sort((a, b) => a.position.distanceTo(pos) - b.position.distanceTo(pos))
          .map(e => {
            const name = e.name || (e as any).username || e.type || 'something';
            const dist = Math.round(e.position.distanceTo(pos));
            return `${name} (${dist} blocks, at ${Math.floor(e.position.x)}, ${Math.floor(e.position.y)}, ${Math.floor(e.position.z)})`;
          });
        description += `\nLife nearby: ${entityList.join('; ')}.\n`;
      } else {
        description += "\nNo living things nearby. You are alone.\n";
      }

      return factory.createResponse(description.trim());
    }
  );
}
