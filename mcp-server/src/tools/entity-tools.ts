import { z } from "zod";
import type { Bot } from 'mineflayer';
import { ToolFactory } from '../tool-factory.js';

type Entity = ReturnType<Bot['nearestEntity']>;

export function registerEntityTools(factory: ToolFactory, getBot: () => Bot): void {
  factory.registerTool(
    "find-entity",
    "Find the nearest entity of a specific type",
    {
      type: z.string().optional().describe("Type of entity to find (empty for any entity)"),
      maxDistance: z.coerce.number().finite().optional().describe("Maximum search distance (default: 16)")
    },
    async ({ type = '', maxDistance = 16 }) => {
      const bot = getBot();
      const entityFilter = (entity: NonNullable<Entity>) => {
        if (!type) return true;
        if (type === 'player') return entity.type === 'player';
        if (type === 'mob') return entity.type === 'mob';
        return Boolean(entity.name && entity.name.includes(type.toLowerCase()));
      };

      const entity = bot.nearestEntity(entityFilter);

      if (!entity || bot.entity.position.distanceTo(entity.position) > maxDistance) {
        return factory.createResponse(`No ${type || 'entity'} found within ${maxDistance} blocks`);
      }

      const entityName = entity.name || (entity as { username?: string }).username || entity.type;
      return factory.createResponse(`Found ${entityName} at position (${Math.floor(entity.position.x)}, ${Math.floor(entity.position.y)}, ${Math.floor(entity.position.z)})`);
    }
  );

  factory.registerTool(
    "find-entities",
    "See all living things nearby — every entity within range",
    {
      type: z.string().optional().describe("Filter by type (e.g., 'mob', 'player', 'cow'). Empty for all."),
      maxDistance: z.coerce.number().finite().optional().describe("Maximum search distance (default: 24)")
    },
    async ({ type = '', maxDistance = 24 }) => {
      const bot = getBot();
      const pos = bot.entity.position;

      const nearby = Object.values(bot.entities)
        .filter(e => {
          if (e === bot.entity) return false;
          if (e.position.distanceTo(pos) > maxDistance) return false;

          if (!type) return true;
          if (type === 'player') return e.type === 'player';
          if (type === 'mob') return e.type === 'mob';
          const name = (e.name || (e as any).username || '').toLowerCase();
          return name.includes(type.toLowerCase());
        })
        .sort((a, b) => a.position.distanceTo(pos) - b.position.distanceTo(pos));

      if (nearby.length === 0) {
        return factory.createResponse(type
          ? `No ${type} within ${maxDistance} blocks.`
          : `Nothing living within ${maxDistance} blocks. You are alone.`);
      }

      let result = `${nearby.length} living thing${nearby.length > 1 ? 's' : ''} nearby:\n\n`;

      nearby.forEach(e => {
        const name = e.name || (e as any).username || e.type || 'unknown';
        const dist = Math.round(e.position.distanceTo(pos));
        const ePos = `(${Math.floor(e.position.x)}, ${Math.floor(e.position.y)}, ${Math.floor(e.position.z)})`;
        result += `- ${name} — ${dist} blocks away at ${ePos}\n`;
      });

      return factory.createResponse(result.trim());
    }
  );
}
