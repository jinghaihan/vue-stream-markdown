import shiki from '@comark/plugin-shiki'
import githubDark from '@shikijs/themes/github-dark'
import githubLight from '@shikijs/themes/github-light'

export default shiki({
  registerDefaultThemes: false,
  themes: { light: githubLight, dark: githubDark },
})
