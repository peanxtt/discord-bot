import type { ChatInputCommandInteraction, StringSelectMenuInteraction, GuildMember } from 'discord.js'
import { EmbedBuilder, ActionRowBuilder, StringSelectMenuBuilder } from 'discord.js'
import { readAssignableRoles, writeAssignableRoles } from './storage.ts'

export async function handleRolesMenu(interaction: ChatInputCommandInteraction): Promise<void> {
  const guildId = interaction.guildId!
  const allIds = await readAssignableRoles(guildId)
  const validIds = allIds.filter(id => interaction.guild!.roles.cache.has(id))

  if (validIds.length === 0) {
    await interaction.reply({ content: 'No self-assignable roles have been set up yet.', ephemeral: true })
    return
  }

  const member = interaction.member as GuildMember
  const memberRoleIds = new Set(member.roles.cache.keys())

  const menu = new StringSelectMenuBuilder()
    .setCustomId('roles:select')
    .setMinValues(0)
    .setMaxValues(validIds.length)
    .addOptions(
      validIds.map(id => {
        const role = interaction.guild!.roles.cache.get(id)!
        const held = memberRoleIds.has(id)
        return { label: held ? `✓ ${role.name}` : role.name, value: id, default: held }
      })
    )

  const row = new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(menu)
  await interaction.reply({ content: 'Select your roles:', components: [row], ephemeral: true })
}

export async function handleRolesSelect(interaction: StringSelectMenuInteraction): Promise<void> {
  const guildId = interaction.guildId!
  const desired = new Set(interaction.values)
  const assignable = new Set(await readAssignableRoles(guildId))

  const member = interaction.member as GuildMember
  const currentHeld = new Set([...member.roles.cache.keys()].filter(id => assignable.has(id)))

  const toAdd = [...desired].filter(id => !currentHeld.has(id))
  const toRemove = [...currentHeld].filter(id => !desired.has(id))

  if (toAdd.length > 0) await member.roles.add(toAdd)
  if (toRemove.length > 0) await member.roles.remove(toRemove)

  const changed = toAdd.length + toRemove.length > 0
  await interaction.update({ content: changed ? 'Roles updated.' : 'No changes made.', components: [] })
}

export async function handleConfigAdd(interaction: ChatInputCommandInteraction): Promise<void> {
  const guildId = interaction.guildId!
  const role = interaction.options.getRole('role', true)
  const ids = await readAssignableRoles(guildId)

  if (ids.includes(role.id)) {
    await interaction.reply({ content: `ℹ <@&${role.id}> is already in the list.`, ephemeral: true })
    return
  }

  ids.push(role.id)
  await writeAssignableRoles(guildId, ids)
  await interaction.reply({ content: `✅ <@&${role.id}> added to self-assignable roles.`, ephemeral: true })
}

export async function handleConfigRemove(interaction: ChatInputCommandInteraction): Promise<void> {
  const guildId = interaction.guildId!
  const role = interaction.options.getRole('role', true)
  const ids = await readAssignableRoles(guildId)
  const index = ids.indexOf(role.id)

  if (index === -1) {
    await interaction.reply({ content: `ℹ <@&${role.id}> was not in the list.`, ephemeral: true })
    return
  }

  ids.splice(index, 1)
  await writeAssignableRoles(guildId, ids)
  await interaction.reply({ content: `✅ <@&${role.id}> removed.`, ephemeral: true })
}

export async function handleConfigList(interaction: ChatInputCommandInteraction): Promise<void> {
  const guildId = interaction.guildId!
  const ids = await readAssignableRoles(guildId)

  if (ids.length === 0) {
    await interaction.reply({ content: 'No self-assignable roles configured yet.', ephemeral: true })
    return
  }

  const lines = ids.map((id, i) => {
    const role = interaction.guild!.roles.cache.get(id)
    return role ? `**${i + 1}.** <@&${id}>` : `**${i + 1}.** ⚠ Unknown role (id: ${id})`
  })

  const embed = new EmbedBuilder()
    .setTitle('Self-Assignable Roles')
    .setDescription(lines.join('\n'))
    .setColor(0x5865f2)
  await interaction.reply({ embeds: [embed], ephemeral: true })
}
