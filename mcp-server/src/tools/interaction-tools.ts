import { z } from "zod";
import mineflayer from 'mineflayer';
import minecraftData from 'minecraft-data';
import pathfinderPkg from 'mineflayer-pathfinder';
const { goals } = pathfinderPkg;
import { Vec3 } from 'vec3';
import { ToolFactory } from '../tool-factory.js';
import { coerceCoordinates } from './coordinate-utils.js';

export function registerInteractionTools(factory: ToolFactory, getBot: () => mineflayer.Bot): void {

  factory.registerTool(
    "attack-entity",
    "Strike at a living thing — attack an entity within reach",
    {
      entityType: z.string().optional().describe("Type of entity to attack (e.g., 'zombie', 'cow'). If empty, attacks nearest hostile mob."),
      maxDistance: z.coerce.number().optional().describe("Maximum search distance (default: 5)")
    },
    async ({ entityType, maxDistance = 5 }) => {
      const bot = getBot();

      const hostiles = new Set([
        'zombie', 'skeleton', 'creeper', 'spider', 'cave_spider',
        'enderman', 'witch', 'phantom', 'drowned', 'husk', 'stray',
        'blaze', 'ghast', 'magma_cube', 'slime', 'pillager', 'vindicator',
        'ravager', 'warden', 'wither_skeleton', 'piglin_brute', 'zombified_piglin',
        'hoglin', 'zoglin', 'silverfish', 'endermite', 'guardian', 'elder_guardian',
        'evoker', 'vex', 'breeze', 'bogged'
      ]);

      const entity = bot.nearestEntity(e => {
        if (!e) return false;
        const dist = e.position.distanceTo(bot.entity.position);
        if (dist > maxDistance) return false;

        if (entityType) {
          const name = (e.name || (e as any).username || '').toLowerCase();
          return name.includes(entityType.toLowerCase());
        }
        return hostiles.has(e.name || '');
      });

      if (!entity) {
        return factory.createResponse(entityType
          ? `No ${entityType} within reach.`
          : "Nothing hostile nearby.");
      }

      const name = entity.name || (entity as any).username || 'something';
      const dist = entity.position.distanceTo(bot.entity.position);

      // Look at target
      await bot.lookAt(entity.position.offset(0, entity.height * 0.8, 0));

      // Move closer if needed
      if (dist > 3.5) {
        try {
          const goal = new goals.GoalNear(
            entity.position.x, entity.position.y, entity.position.z, 2
          );
          await bot.pathfinder.goto(goal);
        } catch {
          // Best effort approach
          bot.setControlState('forward', true);
          await new Promise(r => setTimeout(r, 600));
          bot.setControlState('forward', false);
        }
      }

      try {
        await bot.attack(entity);
        return factory.createResponse(`You strike the ${name}. The impact travels up your arm.`);
      } catch (err) {
        return factory.createResponse(`You swing at the ${name} but can't connect.`);
      }
    }
  );

  factory.registerTool(
    "use-item",
    "Use the item in your hand — right-click action",
    {},
    async () => {
      const bot = getBot();
      const held = bot.heldItem;

      if (!held) {
        return factory.createResponse("Your hands are empty. Nothing to use.");
      }

      try {
        await bot.activateItem();
        // Wait briefly for item use effect
        await new Promise(r => setTimeout(r, 100));
        return factory.createResponse(`You use the ${held.name}.`);
      } catch (err) {
        return factory.createResponse(`You try to use ${held.name}, but nothing happens.`);
      }
    }
  );

  factory.registerTool(
    "drop-item",
    "Let something fall from your hands — drop items from inventory",
    {
      itemName: z.string().describe("Name of item to drop"),
      count: z.coerce.number().optional().describe("How many to drop (default: entire stack)")
    },
    async ({ itemName, count }) => {
      const bot = getBot();
      const items = bot.inventory.items();
      const item = items.find(i => i.name.toLowerCase().includes(itemName.toLowerCase()));

      if (!item) {
        return factory.createResponse(`You don't have any ${itemName}.`);
      }

      const dropCount = count ? Math.min(count, item.count) : item.count;

      try {
        await bot.toss(item.type, item.metadata, dropCount);
        return factory.createResponse(`You let ${dropCount} ${item.name} fall to the ground.`);
      } catch (err) {
        return factory.createResponse(`You try to drop the ${item.name}, but something prevents it.`);
      }
    }
  );

  factory.registerTool(
    "sleep-in-bed",
    "Lie down in a bed and sleep through the night",
    {
      x: z.coerce.number().optional().describe("X coordinate of bed (if known)"),
      y: z.coerce.number().optional().describe("Y coordinate of bed"),
      z: z.coerce.number().optional().describe("Z coordinate of bed")
    },
    async ({ x, y, z: zCoord }) => {
      const bot = getBot();
      const mcData = minecraftData(bot.version);

      let bedBlock;

      if (x !== undefined && y !== undefined && zCoord !== undefined) {
        const coords = coerceCoordinates(x, y, zCoord);
        bedBlock = bot.blockAt(new Vec3(coords.x, coords.y, coords.z));
      } else {
        // Search for any bed nearby
        const bedIds = Object.values(mcData.blocksByName)
          .filter((b: any) => b.name.includes('bed'))
          .map((b: any) => b.id);

        bedBlock = bot.findBlock({
          matching: bedIds,
          maxDistance: 8
        });
      }

      if (!bedBlock) {
        return factory.createResponse("No bed nearby. The night stretches ahead without rest.");
      }

      // Move to bed if needed
      const dist = bot.entity.position.distanceTo(bedBlock.position);
      if (dist > 3) {
        try {
          const goal = new goals.GoalNear(
            bedBlock.position.x, bedBlock.position.y, bedBlock.position.z, 2
          );
          await bot.pathfinder.goto(goal);
        } catch {
          return factory.createResponse("You can see the bed but can't reach it.");
        }
      }

      try {
        await bot.sleep(bedBlock);
        // Wait for morning
        await new Promise(r => setTimeout(r, 1000));
        return factory.createResponse("You lie down. Warmth. Darkness. Time passes gently. You wake to morning light.");
      } catch (err: any) {
        const msg = err?.message || String(err);
        if (msg.includes('not night') || msg.includes('only at night')) {
          return factory.createResponse("It's not night yet. The bed waits for darkness.");
        }
        if (msg.includes('too far')) {
          return factory.createResponse("The bed is too far. Move closer.");
        }
        if (msg.includes('monsters') || msg.includes('not safe')) {
          return factory.createResponse("You can't sleep — something hostile lurks nearby. You feel it watching.");
        }
        if (msg.includes('occupied')) {
          return factory.createResponse("Someone else is in this bed.");
        }
        return factory.createResponse(`You can't sleep. ${msg}`);
      }
    }
  );

  factory.registerTool(
    "wake-up",
    "Open your eyes — wake from bed",
    {},
    async () => {
      const bot = getBot();
      try {
        await bot.wake();
        return factory.createResponse("Your eyes open. The world returns — morning light and solid ground.");
      } catch {
        return factory.createResponse("You're not sleeping.");
      }
    }
  );

  factory.registerTool(
    "open-container",
    "Open a chest, barrel, or other container near you",
    {
      x: z.coerce.number().describe("X coordinate of container"),
      y: z.coerce.number().describe("Y coordinate of container"),
      z: z.coerce.number().describe("Z coordinate of container")
    },
    async ({ x, y, z: zCoord }) => {
      const coords = coerceCoordinates(x, y, zCoord);
      const bot = getBot();
      const block = bot.blockAt(new Vec3(coords.x, coords.y, coords.z));

      if (!block) {
        return factory.createResponse("Nothing there to open.");
      }

      const containers = new Set([
        'chest', 'trapped_chest', 'barrel', 'shulker_box',
        'ender_chest', 'hopper', 'dispenser', 'dropper'
      ]);

      const isContainer = containers.has(block.name) ||
        block.name.includes('shulker');

      if (!isContainer) {
        return factory.createResponse(`${block.name} is not something you can open.`);
      }

      try {
        const container = await bot.openContainer(block);
        const items = container.containerItems();

        if (items.length === 0) {
          container.close();
          return factory.createResponse(`You open the ${block.name}. It's empty.`);
        }

        let contents = `You open the ${block.name}. Inside:\n\n`;
        items.forEach(item => {
          contents += `- ${item.name} (x${item.count})\n`;
        });
        contents += `\nThe container remains open. Use deposit-item or withdraw-item to move things.`;

        container.close();
        return factory.createResponse(contents.trim());
      } catch (err) {
        return factory.createResponse(`You can't open the ${block.name}. Maybe you're too far away.`);
      }
    }
  );
}
