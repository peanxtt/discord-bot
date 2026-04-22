import {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ChannelType,
  OverwriteType,
  Events,
  type Client,
  type ChatInputCommandInteraction,
  type StringSelectMenuInteraction,
} from 'discord.js'
import {
  handleRolesMenu,
  handleRolesSelect,
  handleConfigAdd,
  handleConfigRemove,
  handleConfigList,
} from './commands.ts'

// Public command: /roles — shows the self-assign select menu
export const rolesCommand = new SlashCommandBuilder()
  .setName('roles')
  .setDescription('Pick your self-assignable roles')

// Admin command: /roles-config add|remove|list
export const rolesConfigCommand = new SlashCommandBuilder()
  .setName('roles-config')
  .setDescription('Admin: configure self-assignable roles')
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
  .addSubcommand(sub =>
    sub
      .setName('add')
      .setDescription('Add a role to the self-assignable list')
      .addRoleOption(opt => opt.setName('role').setDescription('Role to add').setRequired(true))
  )
  .addSubcommand(sub =>
    sub
      .setName('remove')
      .setDescription('Remove a role from the self-assignable list')
      .addRoleOption(opt => opt.setName('role').setDescription('Role to remove').setRequired(true))
  )
  .addSubcommand(sub =>
    sub.setName('list').setDescription('List all self-assignable roles')
  )

export function registerRolesModule(client: Client): void {
  // Bootstrap #bot-admin channel on ready
  client.once(Events.ClientReady, async () => {
    const guildId = process.env['GUILD_ID'] ?? ''
    const guild = client.guilds.cache.get(guildId)
    if (!guild) {
      console.log('[roles] Warning: guild not found in cache — skipping #bot-admin setup')
      return
    }

    const existing = guild.channels.cache.find(c => c.name === 'bot-admin')
    if (existing) return

    try {
      await guild.channels.create({
        name: 'bot-admin',
        type: ChannelType.GuildText,
        permissionOverwrites: [
          { id: guild.roles.everyone.id, type: OverwriteType.Role, deny: [PermissionFlagsBits.ViewChannel] },
          {
            id: guild.members.me!.id,
            type: OverwriteType.Member,
            allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory],
          },
        ],
      })
      console.log('[roles] Created #bot-admin channel')
    } catch {
      console.log('[roles] Warning: cannot create #bot-admin — missing ManageChannels permission')
    }
  })

  client.on(Events.InteractionCreate, async (interaction) => {
    try {
      // Handle select menu submission
      if (interaction.isStringSelectMenu() && interaction.customId === 'roles:select') {
        await handleRolesSelect(interaction as StringSelectMenuInteraction)
        return
      }

      if (!interaction.isChatInputCommand()) return

      // /roles — show select menu
      if (interaction.commandName === 'roles') {
        await handleRolesMenu(interaction as ChatInputCommandInteraction)
        return
      }

      // /roles-config add|remove|list — admin management
      if (interaction.commandName === 'roles-config') {
        const sub = interaction.options.getSubcommand()
        const handlers: Record<string, (i: ChatInputCommandInteraction) => Promise<void>> = {
          add: handleConfigAdd,
          remove: handleConfigRemove,
          list: handleConfigList,
        }
        await handlers[sub]?.(interaction as ChatInputCommandInteraction)
      }
    } catch (err) {
      console.error('[roles]', err)
      const msg = 'Something went wrong managing your roles. Please try again.'
      if (interaction.isRepliable() && !interaction.replied && !interaction.deferred)
        await interaction.reply({ content: msg, ephemeral: true })
    }
  })
}
