import type { ChatInputCommandInteraction } from 'discord.js'
import { EmbedBuilder } from 'discord.js'
import { readRules, writeRules } from './storage.ts'

function isAdmin(interaction: ChatInputCommandInteraction): boolean {
  return interaction.memberPermissions?.has('Administrator') === true
}

export async function handleRulesAdd(interaction: ChatInputCommandInteraction): Promise<void> {
  if (!isAdmin(interaction)) {
    await interaction.reply({ content: "You don't have permission to use this command.", ephemeral: true })
    return
  }
  const text = interaction.options.getString('text', true)
  const rules = await readRules(interaction.guildId!)
  rules.push(text)
  await writeRules(interaction.guildId!, rules)
  await interaction.reply({ content: `Rule ${rules.length} added.`, ephemeral: true })
}

export async function handleRulesList(interaction: ChatInputCommandInteraction): Promise<void> {
  const rules = await readRules(interaction.guildId!)
  if (rules.length === 0) {
    await interaction.reply({ content: 'No rules have been set yet.', ephemeral: true })
    return
  }
  const embed = new EmbedBuilder()
    .setTitle('Server Rules')
    .setDescription(rules.map((r, i) => `**${i + 1}.** ${r}`).join('\n'))
    .setColor(0x5865f2)
  await interaction.reply({ embeds: [embed] })
}

export async function handleRulesRemove(interaction: ChatInputCommandInteraction): Promise<void> {
  if (!isAdmin(interaction)) {
    await interaction.reply({ content: "You don't have permission to use this command.", ephemeral: true })
    return
  }
  const number = interaction.options.getInteger('number', true)
  const index = number - 1
  const rules = await readRules(interaction.guildId!)
  if (index < 0 || index >= rules.length) {
    await interaction.reply({ content: `No rule at position ${number}.`, ephemeral: true })
    return
  }
  rules.splice(index, 1)
  await writeRules(interaction.guildId!, rules)
  await interaction.reply({ content: `Rule ${number} removed.`, ephemeral: true })
}

export async function handleRulesClear(interaction: ChatInputCommandInteraction): Promise<void> {
  if (!isAdmin(interaction)) {
    await interaction.reply({ content: "You don't have permission to use this command.", ephemeral: true })
    return
  }
  await writeRules(interaction.guildId!, [])
  await interaction.reply({ content: 'All rules cleared.', ephemeral: true })
}
