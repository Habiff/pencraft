export const site = {
  name: 'Pencraft',
  company: 'Habiff',
  brandLine: 'by habiff.si',
  title: 'Pencraft: open-source, private writing assistant',
  description:
    'Pencraft is an open-source, private, local-first writing assistant. Built-in spelling, grammar and clarity checks run on your computer. The core is MIT-licensed; optional hosted AI is BYOK or Pencraft Cloud, and Pencraft Teams is commercial.',
  siteUrl: 'https://habiff.github.io/pencraft/',
  version: '2.1.3',
  repoSlug: 'Habiff/pencraft',
  githubUrl: 'https://github.com/Habiff/pencraft',
  releasesUrl: 'https://github.com/Habiff/pencraft/releases',
  windowsUrl: 'https://github.com/Habiff/pencraft/releases/download/v2.1.3/Pencraft-Setup.exe',
  installerName: 'Pencraft-Setup.exe',
  extensionUrl: 'https://github.com/Habiff/pencraft/tree/v2.1.3/extension',
  extensionDownloadUrl: 'https://github.com/Habiff/pencraft/releases/download/v2.1.3/Pencraft-Extension.zip',
  firefoxExtensionUrl: 'https://github.com/Habiff/pencraft/releases/download/v2.1.3/Pencraft-Extension-Firefox.zip',
  licenseUrl: 'https://github.com/Habiff/pencraft/blob/main/LICENSE',
  licensingUrl: 'https://github.com/Habiff/pencraft/blob/main/LICENSING.md',
  noticesUrl: 'https://github.com/Habiff/pencraft/blob/main/THIRD_PARTY_NOTICES.md',
  contributingUrl: 'https://github.com/Habiff/pencraft/blob/main/CONTRIBUTING.md',
  issuesUrl: 'https://github.com/Habiff/pencraft/issues',
  securityUrl: 'https://github.com/Habiff/pencraft/security',
  scopeMatrixUrl: 'https://github.com/Habiff/pencraft/blob/main/docs/grammarly-scope-matrix.md',
  orgUrl: 'https://habiff.si',
  rumeUrl: 'https://github.com/Habiff/rume',
  supportEmail: 'support@habiff.si',
  generalEmail: 'hello@habiff.si',
  privacyEmail: 'privacy@habiff.si',
  privacyUrl: '/pencraft/privacy/',
  commercialEmail: 'licenses@habiff.si',
} as const

/**
 * Product Hunt launch switch.
 * Launch day: set `live` to true and check `postUrl` points at the live Product Hunt post.
 * Set `offer` to a short line if you run a launch-day offer; leave it null for none.
 */
export const productHunt = {
  live: true, // Product Hunt launch Dec 25, 2026 12:01 AM PT
  postUrl: 'https://www.producthunt.com/products/pencraft',
  postId: 1381363,
  offer: null as string | null,
}

export const navLinks = [
  { label: 'Compare', href: '#compare' },
  { label: 'Features', href: '#features' },
  { label: 'Privacy', href: '#privacy' },
  { label: 'Videos', href: '#videos' },
  { label: 'Install', href: '#install' },
  { label: 'FAQ', href: '#faq' },
] as const

export interface CompareRow {
  label: string
  pencraft: string
  grammarly: string
}

export const compareRows: CompareRow[] = [
  {
    label: 'Price',
    pencraft:
      'The MIT-licensed core is free for everyone, including companies. Pencraft Cloud credits are a separate paid hosted service; Pencraft Teams has a commercial license.',
    grammarly:
      'Free plan with limits. Pro is a subscription: $12 per member per month billed annually, or $30 billed monthly (US pricing, December 2026).',
  },
  {
    label: 'Where text is processed',
    pencraft:
      'Built-in checks and Light AI run on your PC. BYOK hosted AI (your own provider account or API key) sends text only to that provider. Optional Pencraft Cloud sends text to Pencraft Cloud and its upstream model provider and uses credits.',
    grammarly:
      'In the cloud. Grammarly states that all components that process your data run in its private cloud platform; it is a cloud-based service.',
  },
  {
    label: 'Account required',
    pencraft:
      'No account for the local core. BYOK hosted AI uses your own provider account or key; optional Pencraft Cloud needs a GitHub sign-in; Pencraft Teams uses its commercial license.',
    grammarly: 'Yes. You create a Grammarly account to use it, including the Free plan.',
  },
  {
    label: 'Model choice',
    pencraft:
      'Local models (Ollama, LM Studio), Light AI on Windows, your own AI account or API key (BYOK: GitHub Copilot, Claude, ChatGPT, an OpenAI-compatible endpoint), optional Pencraft Cloud hosted credits, or built-in checks only.',
    grammarly:
      'Grammarly’s own models. No bring-your-own model is listed; Enterprise adds BYOK encryption, not a choice of model.',
  },
  {
    label: 'Offline',
    pencraft:
      'Yes. Built-in checks work offline. Local Light AI and local models also run offline. BYOK hosted AI and Pencraft Cloud need internet.',
    grammarly: 'No. Grammarly says it is an online application that needs a stable internet connection.',
  },
  {
    label: 'Source access',
    pencraft:
      'The core outside ee/ is MIT-licensed and public on GitHub. Read it, fork it or build it yourself. Pencraft Teams in ee/ uses a separate commercial license; Pencraft Cloud is a separate paid hosted service.',
    grammarly: 'Proprietary, closed source.',
  },
]

export const compareNote =
  'Grammarly details come from grammarly.com/plans and Grammarly Support articles on offline use, cloud processing and Pro pricing, checked 24 December 2026. Pencraft details come from this repository and its README. Grammarly is a trademark of its owner; Pencraft is not affiliated with Grammarly.'

export const grammarlySources = [
  { label: 'Grammarly plans', href: 'https://www.grammarly.com/plans' },
  {
    label: 'Offline use',
    href: 'https://support.grammarly.com/hc/en-us/articles/115000091011-Can-I-use-Grammarly-offline',
  },
  {
    label: 'Cloud processing FAQ',
    href: 'https://support.grammarly.com/hc/en-us/articles/20916119474829-Privacy-and-security-FAQs',
  },
  {
    label: 'Pro pricing',
    href: 'https://support.grammarly.com/hc/en-us/articles/115000090011-How-much-does-Grammarly-Pro-cost',
  },
]

export const writingToolGroups: Array<{ group: string; note: string; tools: string[] }> = [
  {
    group: 'Rewrite',
    note: '11 tools',
    tools: ['Improve', 'Shorten', 'Expand', 'Simplify', 'Professional', 'Casual', 'Confident', 'Friendly', 'Persuasive', 'Academic', 'Humanize'],
  },
  {
    group: 'Write',
    note: '7 tools',
    tools: ['Draft', 'Reply', 'Email', 'Continue', 'Titles', 'Outline', 'Brainstorm'],
  },
  {
    group: 'Understand',
    note: '5 tools',
    tools: ['Summarize', 'Key points', 'Meeting notes', 'Translate', 'Explain'],
  },
  {
    group: 'Specialist',
    note: '3 tools',
    tools: ['Reader reactions', 'Grade', 'Custom instruction'],
  },
]

export const aiConnectors = [
  'GitHub Copilot',
  'Claude',
  'ChatGPT',
  'Ollama',
  'LM Studio',
  'OpenAI-compatible API',
  'Google Gemini',
  'xAI Grok',
  'Groq',
  'OpenRouter',
  'DeepSeek',
  'Mistral',
]

export const lightAiPoints = [
  'One-click download inside the app; about 1 GB',
  'llama.cpp runtime plus Qwen2.5 1.5B Instruct',
  'Runs on your CPU; no graphics card needed',
  'Cancel the download or remove it at any time',
]

export interface Step {
  title: string
  body: string
  hint?: string
}

export const howSteps: Step[] = [
  {
    title: 'Type like you always do',
    body: 'Open Notepad, Word, Outlook, Teams, Pages, Mail or another app with a text box and write. Pencraft reads the field you are typing in and marks mistakes as you go. The Pencraft bubble sits in the corner of the field and shows how many fixes are waiting.',
    hint: 'On Windows, underline colours mark spelling, grammar, clarity and style.',
  },
  {
    title: 'Hover to review',
    body: 'Point at an underlined word. A small card opens beside it with the problem, the suggested fix and three choices: Accept, Dismiss or Add to dictionary. Your cursor stays where it is; the card never takes focus.',
    hint: 'No selecting, no copying, no switching tabs.',
  },
  {
    title: 'Click to accept one fix',
    body: 'Accept replaces only the underlined word or phrase in place. Other fixes stay where they are and the count on the bubble goes down. Your clipboard is untouched, and Ctrl+Z in the app still undoes the change.',
    hint: 'You choose every change; nothing is rewritten behind your back.',
  },
  {
    title: 'Stay in control',
    body: 'Click the bubble to review every suggestion for the field, or ask your AI to write or rewrite it and preview the draft before it goes in. Drag the bubble out of the way and Pencraft remembers the spot for that app. Pause checking from the tray, the menu bar or the bubble itself.',
    hint: 'Optional fallback: select text and press Ctrl + Shift + Space.',
  },
]

export const installSteps: Step[] = [
  {
    title: 'Download the Windows app',
    body: `On Windows 10/11 (64-bit), get Pencraft-Setup.exe from the v${site.version} GitHub release. The v${site.version} release has no macOS ZIP assets, so there is no tested macOS download. The AI model is not bundled.`,
    hint: 'Windows 10 or 11, 64-bit. The source includes macOS code, but no packaged macOS build is in v2.1.3.',
  },
  {
    title: 'Pass the first-launch prompt',
    body: 'Pencraft is new and not yet code-signed. If SmartScreen says “Windows protected your PC”, click More info, then Run anyway. The installer is the same file on the GitHub release page.',
  },
  {
    title: 'Install it',
    body: 'Run setup and keep the default folder or pick your own; no admin rights are needed. Pencraft opens when the install finishes and waits in the system tray.',
    hint: 'Pencraft runs from the system tray on Windows. There is no macOS build in v2.1.3.',
  },
  {
    title: 'Allow live checking',
    body: 'On Windows, live checking works without extra permission. The macOS source path uses Accessibility access, but the latest release has no macOS build to install.',
  },
  {
    title: 'Meet the first-run tour',
    body: 'A short tour opens the first time. It shows live checking, the AI options and where settings live. You can replay the tour later from Settings in the app. Closing the window keeps Pencraft running in the tray, so live checking stays on.',
  },
]

export const uninstallSteps: Step[] = [
  {
    title: 'Open installed apps',
    body: 'On Windows, open Start, then Settings → Apps → Installed apps (Apps & features on Windows 10). If you run a macOS source build, drag Pencraft to the Trash and empty the Trash.',
  },
  {
    title: 'Uninstall Pencraft',
    body: 'On Windows, find Pencraft in the list, open the menu next to it and choose Uninstall. Confirm the prompt and follow the uninstaller. macOS source builds need no uninstaller.',
  },
  {
    title: 'Remove local data (optional)',
    body: 'Settings, your personal dictionary and any downloaded Light AI files live in %APPDATA%\\Pencraft on Windows and ~/Library/Application Support/Pencraft on macOS. Delete that folder if you want a completely fresh start or to free the disk space.',
  },
  {
    title: 'Remove the browser extension (optional)',
    body: 'If you side-loaded the Pencraft extension for web pages, remove it from your browser’s extensions page and delete the extension folder you loaded.',
  },
]

export interface UseCase {
  title: string
  body: string
  tag: string
}

export const useCases: UseCase[] = [
  {
    tag: 'Email',
    title: 'Outlook and webmail',
    body: 'Catch typos and awkward phrasing before you press Send. Hover a word, accept the fix and keep writing without leaving the message.',
  },
  {
    tag: 'Documents',
    title: 'Reports, proposals and docs',
    body: 'Clean up long drafts in Word or your notes app. Spelling and grammar run offline, so the built-in checks work on a plane or a locked-down network.',
  },
  {
    tag: 'Chat',
    title: 'Teams, Slack and quick replies',
    body: 'Small fixes matter in fast messages too. The bubble stays in the corner of the field, you can drag it aside, and the fix card only appears when you hover a word.',
  },
  {
    tag: 'Applications',
    title: 'Cover letters and job forms',
    body: 'A second pair of eyes on the text that counts. Personalise the dictionary with names and terms so the underline only shows real mistakes.',
  },
  {
    tag: 'Browser',
    title: 'Gmail, Docs and online forms',
    body: 'The included browser extension brings the same bubble, underlines and fix card to web pages in Chrome, Edge, Firefox, Brave, Arc and Opera, plus snippets and a tone chip.',
  },
  {
    tag: 'Drafting',
    title: 'Long drafts in the Write tab',
    body: 'A focused editor inside Pencraft with live checks, tone, readability, style advice and 26 AI tools: shorten, expand, humanize, draft a reply, write an email, summarize, translate, grade and more.',
  },
  {
    tag: 'Bilingual',
    title: 'Writing in another language',
    body: 'English has full grammar and spelling. More than 45 other languages get offline spelling packs and safe rules; six packs are included and the rest download in one click.',
  },
]

export interface FaqItem {
  question: string
  answer: string
}

export const faqs: FaqItem[] = [
  {
    question: 'Is Pencraft free?',
    answer:
      'Yes. The MIT-licensed core outside ee/ is free to download and use, including at work. Pencraft Cloud is an optional paid hosted AI service with credits; Pencraft Teams in ee/ needs a separate commercial license.',
  },
  {
    question: 'Is my writing private?',
    answer:
      'The local core — built-in checks plus local Light AI — needs no account and sends no telemetry. Text leaves your computer only when you choose a hosted engine: BYOK hosted AI sends text to the provider you pick, and optional Pencraft Cloud uses a GitHub sign-in and credits to send text to Pencraft Cloud and its upstream model provider. The app and browser extension send no telemetry; the website uses Google Analytics via Google Tag Manager (see the privacy policy). With built-in checks only, or Turn AI off selected in the AI tab, nothing leaves your computer. Settings, your dictionary and progress data stay in your local data folder.',
  },
  {
    question: 'How is Pencraft different from Grammarly?',
    answer:
      'Pencraft covers the local core of Grammarly: live checking in any app, one-click fixes, a browser extension, tone, readability, writing goals, a personal dictionary, voice profile, snippets, a style guide, AI rewrites and chat, local originality and authorship views, and local progress insights. The bigger differences are that built-in checks run on your PC, the MIT-licensed core is free without a subscription, you can bring your own AI model or account (BYOK) or use optional Pencraft Cloud credits, and the core is public. Pencraft does not build Grammarly’s cloud services: enterprise admin and SSO, mobile keyboards, connectors, an MCP layer, a web-scale plagiarism index or team analytics. Pencraft Teams is a separate commercial module. The scope matrix lists each capability. Pencraft is not affiliated with Grammarly.',
  },
  {
    question: 'Which AI models can I use?',
    answer:
      'You choose one engine at a time in the AI tab: built-in checks only (the default), Light AI on your CPU (llama.cpp with Qwen2.5 1.5B Instruct, about 1 GB, downloaded only when you ask), a browser sign-in to your own GitHub Copilot, Claude or ChatGPT account with no API key, a local server such as Ollama or LM Studio, any OpenAI-compatible endpoint with your own API key, or optional Pencraft Cloud hosted credits with GitHub sign-in (separate from BYOK). Pencraft also finds API keys already in your environment and lists installed AI apps.',
  },
  {
    question: 'Does Pencraft work on macOS and Linux?',
    answer:
      'The latest public release is v2.1.3 for Windows 10/11 (64-bit). The source includes a macOS 13+ app path (Apple Silicon and Intel) with Accessibility support, but the v2.1.3 release has no macOS ZIP assets and no tested macOS download exists. Do not use older unverified ZIPs; watch the releases page for a future tested macOS build. There is no Linux build. The MIT-licensed core is public, so you can read or build the source yourself.',
  },
  {
    question: 'What is the Pencraft bubble?',
    answer:
      'The bubble is the lime tile with the pen that appears in the text field you are typing in, empty or not. A number on it shows how many fixes are waiting. Click it to accept or dismiss suggestions, or to ask the AI you set up to write or rewrite the field: you see the draft first, then choose Replace text, Insert at cursor or Copy. Drag it anywhere around the field and Pencraft remembers the spot for that app. Hover it to turn Pencraft off in that app or for an hour. Without an AI engine the bubble still shows built-in suggestions.',
  },
  {
    question: 'Do I have to select text or copy and paste?',
    answer:
      'No. Live checking reads the field you are typing in, marks mistakes and lets you accept a fix with one click. Your clipboard is not touched and Ctrl+Z still works in the app. If an app does not support live checking, select text and press Ctrl + Shift + Space as a fallback.',
  },
  {
    question: 'Which apps does it work in?',
    answer:
      'Live checking works in apps that expose their text to the system accessibility layer, such as Notepad, Word, Outlook, Teams and many others. On Windows, mistakes get coloured underlines in place and the Pencraft bubble sits in the field with the number of fixes. The macOS source path uses the bubble and suggestion list. For web pages, load the included browser extension in Chrome, Edge, Brave, Arc, Opera or Firefox.',
  },
  {
    question: 'Does it work offline?',
    answer:
      'Yes. Built-in spelling, grammar and clarity checks run on your PC with Harper and Hunspell. No AI is needed for them, and the AI tab has a Turn AI off button that keeps AI off entirely. Light AI also runs offline after its one-time download. BYOK hosted AI and Pencraft Cloud need internet.',
  },
  {
    question: 'Is the AI model included in the installer?',
    answer:
      'No, the installer stays small. Light AI is a one-click download inside the app: the llama.cpp runtime and a Qwen2.5 1.5B Instruct model, about 1 GB, running on your CPU with no graphics card needed. You can cancel or remove it at any time.',
  },
  {
    question: 'Is Pencraft open source?',
    answer:
      'Yes. The Pencraft core is open source under the MIT License, which permits commercial use, modification and redistribution. Teams is covered by a separate commercial license. Third-party components keep their own licenses.',
  },
  {
    question: 'Does Pencraft update itself?',
    answer:
      'Yes. Open Settings → Software updates and choose Check for updates. Pencraft checks GitHub Releases. On Windows it downloads the official installer, checks it against the SHA-256 published with the release, then starts the installer and closes Pencraft so the update can finish. On macOS source builds it links to the release page; the v2.1.3 release has no macOS zip. A quiet check also runs after the app starts, and the tray shows a note when an update is ready.',
  },
  {
    question: 'Where do I get the browser extension?',
    answer:
      'The extension is included in the installed Windows app under resources\\extension. You can also download Pencraft-Extension.zip for Chrome, Edge, Brave, Arc and Opera, or Pencraft-Extension-Firefox.zip for Firefox, from the v2.1.3 GitHub release and unzip it. For Chrome or Edge, open chrome://extensions or edge://extensions, turn on Developer mode, choose Load unpacked, pick the pencraft-extension folder, and paste your local bridge token from Pencraft Settings. For Firefox 121+, open about:debugging#/runtime/this-firefox, choose Load Temporary Add-on and pick manifest.json inside the Firefox folder.',
  },
  {
    question: 'What is the Write tab?',
    answer:
      'The Write tab is a focused editor inside Pencraft. It checks text as you write, shows word counts, reading time, readability, tone and style advice for your writing goal, and gives you 26 AI writing tools: improve, shorten, expand, simplify, tone rewrites, humanize, draft, reply, email, titles, outline, brainstorm, summarize, key points, meeting notes, translate, explain, reader reactions, grade and a custom instruction. You can also chat with the AI about your draft, compare it with reference text you paste in, and track authorship locally. The draft stays on your PC.',
  },
  {
    question: 'Can I use my own style guide, voice and snippets?',
    answer:
      'Yes. In Settings you can set preferred terms (for example utilize → use) that appear as style suggestions and guide AI rewrites, choose a writing goal, pick tones for documents and messages, describe your role and audience, paste a writing sample, and save text snippets. In the browser extension, type a backslash at the start of a word to open the snippet picker, or use a symbol shortcut such as ;addr to expand as you type. Snippets work in text areas and text inputs; contenteditable pages such as Gmail message bodies and Google Docs do not expand snippets.',
  },
  {
    question: 'Does Pencraft include tone, readability and AI detection?',
    answer:
      'Yes, as local estimates. Tone uses an English word list and scores nine labels with a confidence value; text in other languages usually gets low confidence. Readability uses Flesch reading ease for English and sentence length for other languages. The AI-style estimate is a transparent heuristic from sentence rhythm, common AI phrases, linking words and punctuation habits; it explains its signals and is not proof of AI use. The originality check compares your text with reference text you paste in. Pencraft does not search the web for plagiarism and does not use a trained AI detector.',
  },
  {
    question: 'How do I uninstall Pencraft?',
    answer:
      'On Windows, open Settings → Apps → Installed apps, find Pencraft and choose Uninstall. For a macOS source build, drag Pencraft from Applications to the Trash. To remove settings, your dictionary and any downloaded Light AI files too, delete %APPDATA%\\Pencraft on Windows or ~/Library/Application Support/Pencraft on macOS.',
  },
]
