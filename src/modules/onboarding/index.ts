import { type Client, Events } from 'discord.js'
import { handleMemberJoin, handleVerifyButton } from './welcome.ts'

export function registerOnboardingModule(client: Client): void {
  client.on(Events.GuildMemberAdd, (member) => {
    handleMemberJoin(member).catch((err: unknown) => {
      console.error('[onboarding] guildMemberAdd error:', err)
    })
  })

  client.on(Events.InteractionCreate, async (interaction) => {
    if (!interaction.isButton()) return
    if (!interaction.customId.startsWith('verify:')) return

    try {
      await handleVerifyButton(interaction)
    } catch (err) {
      console.error('[onboarding] verify button error:', err)
      if (!interaction.replied) {
        await interaction.reply({ content: 'Something went wrong. Please try again.', ephemeral: true })
      }
    }
  })
}
