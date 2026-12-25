export const site = {
  name: 'Pencraft',
  company: 'Habiff',
  brandLine: 'by habiff.si',
  title: 'Pencraft: open-source, private writing assistant',
  description:
    'Pencraft is an open-source, private, local-first writing assistant for Windows and macOS. Built-in spelling, grammar and clarity checks run on your computer. Optional AI uses the engine you choose, including optional Pencraft Cloud credits.',
  siteUrl: 'https://habiff.github.io/pencraft/',
  // Latest public release (Windows, extension zips and checksums).
  version: '2.1.3',
  // Latest public release that includes macOS zips (v2.1.3 has none).
  macVersion: '2.1.0',
  repoSlug: 'Habiff/pencraft',
  githubUrl: 'https://github.com/Habiff/pencraft',
  releasesUrl: 'https://github.com/Habiff/pencraft/releases',
  releaseUrl: 'https://github.com/Habiff/pencraft/releases/tag/v2.1.3',
  windowsUrl: 'https://github.com/Habiff/pencraft/releases/download/v2.1.3/Pencraft-Setup.exe',
  windowsShaUrl: 'https://github.com/Habiff/pencraft/releases/download/v2.1.3/Pencraft-Setup.exe.sha256',
  installerName: 'Pencraft-Setup.exe',
  macReleaseUrl: 'https://github.com/Habiff/pencraft/releases/tag/v2.1.0',
  macArmUrl: 'https://github.com/Habiff/pencraft/releases/download/v2.1.0/Pencraft-mac-arm64.zip',
  macArmShaUrl: 'https://github.com/Habiff/pencraft/releases/download/v2.1.0/Pencraft-mac-arm64.zip.sha256',
  macIntelUrl: 'https://github.com/Habiff/pencraft/releases/download/v2.1.0/Pencraft-mac-x64.zip',
  macIntelShaUrl: 'https://github.com/Habiff/pencraft/releases/download/v2.1.0/Pencraft-mac-x64.zip.sha256',
  extensionUrl: 'https://github.com/Habiff/pencraft/tree/main/extension',
  extensionDownloadUrl: 'https://github.com/Habiff/pencraft/releases/download/v2.1.3/Pencraft-Extension.zip',
  extensionShaUrl: 'https://github.com/Habiff/pencraft/releases/download/v2.1.3/Pencraft-Extension.zip.sha256',
  firefoxExtensionUrl: 'https://github.com/Habiff/pencraft/releases/download/v2.1.3/Pencraft-Extension-Firefox.zip',
  firefoxExtensionShaUrl: 'https://github.com/Habiff/pencraft/releases/download/v2.1.3/Pencraft-Extension-Firefox.zip.sha256',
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
  live: false, // ← flip to true on launch day
  postUrl: 'https://www.producthunt.com/products/pencraft',
  offer: null as string | null,
}

export const navLinks = [
  { label: 'Features', href: '#features' },
  { label: 'Compare', href: '#compare' },
  { label: 'Privacy', href: '#privacy' },
  { label: 'Extension', href: '#use-cases' },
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
      'The MIT-licensed core is free for everyone, including companies.',
    grammarly:
      'Free plan with limits. Pro requires a subscription.',
  },
  {
    label: 'Where text is processed',
    pencraft:
      'On your PC. Built-in checks use Harper and Hunspell locally, and optional Light AI (Windows) runs on your CPU. Text goes out only to the AI engine you choose: your provider, a local model, or optional Pencraft Cloud.',
    grammarly:
      'In the cloud. Grammarly describes itself as a cloud-based service that processes your data on its own private cloud platform.',
  },
  {
    label: 'Account required',
    pencraft:
      'No account for offline checks. Cloud and third-party AI services may require sign-in.',
    grammarly: 'Yes. You create a Grammarly account to use it, including the Free plan.',
  },
  {
    label: 'Model choice',
    pencraft:
      'Bring your own: a local model (Ollama, LM Studio and more), an API key, a Copilot, Claude or ChatGPT account, Light AI on Windows, optional Pencraft Cloud credits, or built-in checks only.',
    grammarly:
      'Grammarly’s own models. Its plans list no bring-your-own model; Enterprise adds BYOK encryption keys, not a choice of model.',
  },
  {
    label: 'Offline',
    pencraft:
      'Yes. Spelling, grammar and clarity checks work with no internet connection. On Windows, optional Light AI also runs offline on your CPU.',
    grammarly: 'No. Grammarly says it is an online application that needs a stable internet connection.',
  },
  {
    label: 'Source access',
    pencraft:
      'The MIT-licensed core is public on GitHub. Read it, fork it or build it yourself.',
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
  'One-click download in the Windows app; about 1.1 GB',
  'llama.cpp runtime plus Qwen2.5 1.5B Instruct',
  'Runs on your CPU; no graphics card needed',
  'Cancel the download or remove it at any time',
  'Not in the macOS app yet: use a local model, API key or AI account there',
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
    body: 'Pause checking everywhere, or only in the app in front of you, from the tray or the menu bar. On web pages, the extension bubble also lets you review every suggestion for a field or have your AI draft a rewrite, which you preview before it goes in.',
    hint: 'Fallback for apps that hide their text: select it and press Ctrl+Shift+Space (Cmd+Shift+Space on a Mac).',
  },
]

export const installSteps: Step[] = [
  {
    title: 'Download the app',
    body: 'On Windows, get Pencraft-Setup.exe from the v2.1.3 GitHub release. On macOS, choose Pencraft-mac-arm64.zip on Apple Silicon (M1 or newer) or Pencraft-mac-x64.zip on an Intel Mac from the v2.1.0 release, the latest release with macOS builds. No AI model is bundled; the downloads are about 165 MB (Mac) and 215 MB (Windows).',
    hint: 'Windows 10 or 11, 64-bit · macOS 13 or newer.',
  },
  {
    title: 'Pass the first-launch prompt',
    body: 'Pencraft is new and not yet code-signed. On Windows, if SmartScreen says “Windows protected your PC”, click More info, then Run anyway. On macOS, right-click (or Control-click) Pencraft in Applications, choose Open, then Open again. Each file has a SHA-256 checksum on the release page if you want to verify it.',
  },
  {
    title: 'Install it',
    body: 'On Windows, run setup and keep the default folder or pick your own; no admin rights are needed. On macOS, unzip the download and move Pencraft to your Applications folder. Pencraft opens when the install finishes.',
    hint: 'Pencraft runs from the menu bar on macOS and the system tray on Windows.',
  },
  {
    title: 'Allow live checking',
    body: 'On macOS, the first live check asks for Accessibility access. Open System Settings → Privacy & Security → Accessibility and turn on Pencraft; live checking then connects by itself. On Windows it works without extra permission.',
  },
  {
    title: 'Meet the first-run tour',
    body: 'A short tour opens the first time. It shows live checking, the AI options and where settings live. You can replay the tour later from Settings in the app. Closing the window keeps Pencraft running in the tray or menu bar, so live checking stays on.',
  },
]

export const uninstallSteps: Step[] = [
  {
    title: 'Open installed apps',
    body: 'On Windows, open Start, then Settings → Apps → Installed apps (Apps & features on Windows 10). On macOS, open Applications and drag Pencraft to the Trash, then empty the Trash.',
  },
  {
    title: 'Uninstall Pencraft',
    body: 'On Windows, find Pencraft in the list, open the menu next to it and choose Uninstall. Confirm the prompt and follow the uninstaller. On macOS, no uninstaller is needed.',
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
    body: 'Fast messages deserve clean spelling too. The bubble stays in the corner of the field, and the fix card appears only when you point at an underlined word.',
  },
  {
    tag: 'Applications',
    title: 'Cover letters and job forms',
    body: 'A second pair of eyes on the text that counts. Add names and terms to your dictionary so underlines mark only real mistakes.',
  },
  {
    tag: 'Browser',
    title: 'Gmail, Docs and online forms',
    body: 'The included extension brings the bubble, underlines and fix card to Chrome, Edge, Firefox, Brave, Arc and Opera. Click the bubble to review fixes or draft with AI, drag it aside, or turn it off for a site.',
  },
  {
    tag: 'Drafting',
    title: 'Long drafts in the Write tab',
    body: 'A focused editor inside Pencraft with live checks, tone, readability, style advice and 26 AI tools: shorten, expand, humanize, draft a reply, write an email, summarize, translate, grade and more.',
  },
  {
    tag: 'Bilingual',
    title: 'Writing in another language',
    body: 'English has full grammar and spelling. 45 other languages get offline spelling packs and safe rules: six are included and the rest download in one click.',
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
      'Yes. The MIT-licensed core is free to download and use, including at work. Optional Cloud credits and Teams licensing are separate.',
  },
  {
    question: 'Is my writing private?',
    answer:
      'Built-in checks and Light AI run on your PC, with no account and no telemetry. Text is sent out only when you connect an AI provider yourself or turn on optional Pencraft Cloud (GitHub sign-in, credits for hosted AI); with built-in checks only, or with Turn AI off selected in the AI tab, no text leaves your computer; the app still checks GitHub Releases for updates. Settings, your dictionary and progress data stay in your local data folder.',
  },
  {
    question: 'What is Pencraft Cloud?',
    answer:
      'Pencraft Cloud is optional hosted AI paid with credits: 500 credits for $5 or 2,500 credits for $20 in the current Cloud configuration. Sign in with GitHub in the AI tab (or on this site) and buy credits through Stripe. AI tools and Cloud requests send text to Pencraft Cloud and use credits. Built-in checks stay free and offline, and you can use your own AI provider instead.'
  },
  {
    question: 'How is Pencraft different from Grammarly?',
    answer:
      'Pencraft is an open-source Grammarly alternative for Windows and macOS. It checks spelling and grammar offline in supported fields. You can review the code, use your own AI provider or skip AI entirely.',
  },
  {
    question: 'Which AI models can I use?',
    answer:
      'You choose one engine at a time in the AI tab: built-in checks only (the default), Light AI on your CPU in the Windows app (llama.cpp with Qwen2.5 1.5B Instruct, about 1.1 GB, downloaded only when you ask), optional Pencraft Cloud credits (GitHub sign-in, paid packs), a browser sign-in to your own GitHub Copilot, Claude or ChatGPT account with no API key, a local server such as Ollama or LM Studio, or any OpenAI-compatible endpoint with your own API key. Pencraft also finds API keys already in your environment and lists installed AI apps.',
  },
  {
    question: 'Does Pencraft work on macOS and Linux?',
    answer:
      'Pencraft ships for Windows 10/11 (64-bit) and macOS 13 or newer, on Apple Silicon and Intel Macs. The v2.1.3 release has the Windows installer and browser extension zips; the latest release with macOS zips is v2.1.0. Live checking works through Windows UI Automation on Windows and the Accessibility API on macOS. On macOS there are no inline underlines: the bubble shows the fix count, and Cmd+Shift+Space checks selected text. Light AI is Windows only for now. There is no Linux build.',
  },
  {
    question: 'What is the Pencraft bubble?',
    answer:
      'The bubble shows the suggestion count in supported fields, with a lime pen even in empty fields. In the desktop app, point at an underlined word to review a fix; every fix in that sentence lights up so you can apply them all in one click. In the browser extension, click the bubble to accept or dismiss suggestions or to have your AI write or rewrite the field; you see the draft first. You can also drag it aside or turn it off for a site. Without an AI engine, the bubble still shows built-in suggestions.',
  },
  {
    question: 'Do I have to select text or copy and paste?',
    answer:
      'No. Live checking reads the field you are typing in, marks mistakes and lets you accept a fix with one click. Your clipboard is not touched and Ctrl+Z still works in the app. If an app does not support live checking, select the text and press Ctrl+Shift+Space (Cmd+Shift+Space on a Mac).',
  },
  {
    question: 'Which apps does it work in?',
    answer:
      'Live checking works in apps that expose their text to the system accessibility layer, such as Notepad, Word, Outlook, Teams, Pages, Mail and many others. On Windows, mistakes get coloured underlines in place. On both systems the Pencraft bubble sits in the field with the number of fixes. For web pages, load the included browser extension in Chrome, Edge, Brave, Arc, Opera or Firefox.',
  },
  {
    question: 'Does it work offline?',
    answer:
      'Yes. Built-in spelling, grammar and clarity checks run on your PC with Harper and Hunspell. No AI is needed for them, and the Turn AI off button in the AI tab keeps AI off entirely. On Windows, Light AI also runs offline after its one-time download.',
  },
  {
    question: 'Is the AI model included in the installer?',
    answer:
      'No. Light AI is a separate one-click download in the Windows app: the llama.cpp runtime and the Qwen2.5 1.5B Instruct model, about 1.1 GB, running on your CPU with no graphics card needed. You can cancel or remove it at any time.',
  },
  {
    question: 'Is Pencraft open source?',
    answer:
      'Yes. The Pencraft core is open source under the MIT License, which permits commercial use, modification and redistribution. Teams is covered by a separate commercial license. Third-party components keep their own licenses.',
  },
  {
    question: 'Does Pencraft update itself?',
    answer:
      'Yes. Open Settings → Software updates and choose Check for updates. Pencraft checks GitHub Releases. On Windows it downloads the official installer, checks it against the SHA-256 published with the release, then starts the installer and closes Pencraft so the update can finish. On macOS it tells you when a new version is out and links to the release page for the new zip. A quiet check also runs after the app starts, and the tray shows a note when an update is ready.',
  },
  {
    question: 'Where do I get the browser extension?',
    answer:
      'The extension is included in the installed app under resources\\extension (Windows) or Contents/Resources/extension (macOS). You can also download Pencraft-Extension.zip for Chrome, Edge, Brave, Arc and Opera, or Pencraft-Extension-Firefox.zip for Firefox, from the GitHub release and unzip it. For Chrome or Edge, open chrome://extensions or edge://extensions, turn on Developer mode, choose Load unpacked, pick the pencraft-extension folder, and paste your local bridge token from Pencraft Settings. For Firefox 121+, open about:debugging#/runtime/this-firefox, choose Load Temporary Add-on and pick manifest.json inside the Firefox folder.',
  },
  {
    question: 'What is the Write tab?',
    answer:
      'The Write tab is a focused editor and local document library inside Pencraft. Keep several documents with search and tags, save snapshots and restore or compare them, and export or import plain text, Markdown or a JSON backup. It checks the first 20,000 characters as you write, shows word counts, reading time, readability, tone and style advice for your writing goal, and gives you 26 AI writing tools: improve, shorten, expand, simplify, tone rewrites, humanize, draft, reply, email, titles, outline, brainstorm, summarize, key points, meeting notes, translate, explain, reader reactions, grade and a custom instruction. You can also chat with the AI about your draft, compare it with reference text you paste in, and keep an opt-in local writing log per document. Documents stay on your PC.',
  },
  {
    question: 'Does Pencraft learn from my fixes?',
    answer:
      'Only if you turn on Adaptive writing in Settings. It is off by default and kept on this PC. Pencraft counts fixes you accept or dismiss for each app without storing your text. After three matching decisions with a clear majority, an accepted fix becomes guidance for AI rewrites in that app, and a repeatedly dismissed suggestion is hidden in that app. Your style guide always takes priority. You can delete one entry, copy the learned data as JSON or reset all of it.',
  },
  {
    question: 'Can I use my own style guide, voice and snippets?',
    answer:
      'Yes. In Settings you can set preferred terms (for example utilize → use) that appear as style suggestions and guide AI rewrites, choose a writing goal, pick tones for documents and messages, describe your role and audience, paste a writing sample, and save text snippets. The browser extension includes a snippet picker: type a backslash at the start of a word in a text area or text input to search snippets, or use a symbol shortcut such as ;addr to expand as you type. Contenteditable pages such as Gmail message bodies and Google Docs do not expand snippets.',
  },
  {
    question: 'Does Pencraft include tone, readability and AI detection?',
    answer:
      'Yes, as local estimates. Tone uses an English word list and scores nine labels with a confidence value; text in other languages usually gets low confidence. Readability uses Flesch reading ease for English and sentence length for other languages. The AI-style estimate is a transparent heuristic from sentence rhythm, common AI phrases, linking words and punctuation habits; it explains its signals and is not proof of AI use. The originality check compares your text with reference text you paste in. Pencraft does not search the web for plagiarism and does not use a trained AI detector.',
  },
  {
    question: 'How do I uninstall Pencraft?',
    answer:
      'On Windows, open Settings → Apps → Installed apps, find Pencraft and choose Uninstall. On macOS, drag Pencraft from Applications to the Trash. To remove settings, your dictionary and any downloaded Light AI files too, delete %APPDATA%\\Pencraft on Windows or ~/Library/Application Support/Pencraft on macOS.',
  },
]
