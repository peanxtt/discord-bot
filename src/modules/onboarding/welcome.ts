import {
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  type GuildMember,
  type ButtonInteraction,
} from 'discord.js'
import { loadConfig } from '../../config.ts'

export async function handleMemberJoin(member: GuildMember): Promise<void> {
  const config = loadConfig()

  if (member.roles.cache.has(config.VERIFIED_ROLE_ID)) return

  const channel = member.guild.channels.cache.get(config.WELCOME_CHANNEL_ID)
  if (!channel?.isTextBased()) {
    console.error(`[onboarding] Welcome channel ${config.WELCOME_CHANNEL_ID} not found or not text-based`)
    return
  }

  const embed = new EmbedBuilder()
    .setTitle(`Welcome to the server, ${member.displayName}!`)
    .setDescription('Please read the rules and click the button below to gain access.')
    .setColor(0x57f287)

  const button = new ButtonBuilder()
    .setCustomId(`verify:${member.id}`)
    .setLabel("I've read the rules")
    .setStyle(ButtonStyle.Success)

  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(button)
  await channel.send({ embeds: [embed], components: [row] })
}

export async function handleVerifyButton(interaction: ButtonInteraction): Promise<void> {
  const config = loadConfig()
  const parts = interaction.customId.split(':')
  const memberId = parts[1] ?? interaction.user.id

  const member =
    interaction.guild?.members.cache.get(memberId) ??
    (await interaction.guild?.members.fetch(memberId))

  if (!member) {
    await interaction.reply({ content: 'Could not find your member record.', ephemeral: true })
    return
  }

  await member.roles.add(config.VERIFIED_ROLE_ID)

  const disabledButton = ButtonBuilder.from(interaction.component).setDisabled(true)
  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(disabledButton)
  await interaction.update({ components: [row] })
}
