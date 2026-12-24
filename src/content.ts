export const site = {
  name: 'Pencraft',
  tagline: 'Write your best, everywhere you type.',
  description:
    'Pencraft is a free writing assistant for Windows and macOS. It checks the text box you type in, in any app, and fixes mistakes in place. Built-in checks work offline; AI is optional, with browser sign-in for GitHub Copilot, Claude and ChatGPT.',
  downloadUrl: 'https://github.com/vyva360-byte/pencraft/releases/latest',
  githubUrl: 'https://github.com/vyva360-byte/pencraft',
  licenseUrl: 'https://github.com/vyva360-byte/pencraft/blob/main/LICENSE',
  commercialLicenseUrl: 'https://github.com/vyva360-byte/pencraft/blob/main/COMMERCIAL-LICENSE.md',
  noticesUrl: 'https://github.com/vyva360-byte/pencraft/blob/main/THIRD_PARTY_NOTICES.md',
  extensionUrl: 'https://github.com/vyva360-byte/pencraft/tree/main/extension',
  extensionDownloadUrl: 'https://github.com/vyva360-byte/pencraft/releases/latest/download/Pencraft-Extension.zip',
  installerName: 'Pencraft-Setup.exe',
  macArmUrl: 'https://github.com/vyva360-byte/pencraft/releases/latest/download/Pencraft-mac-arm64.zip',
  macIntelUrl: 'https://github.com/vyva360-byte/pencraft/releases/latest/download/Pencraft-mac-x64.zip',
} as const

export const navLinks = [
  { label: 'How it works', href: '#how' },
  { label: 'Videos', href: '#videos' },
  { label: 'Install', href: '#install' },
  { label: 'AI', href: '#ai' },
  { label: 'Use cases', href: '#use-cases' },
  { label: 'License', href: '#license' },
] as const

export interface Step {
  title: string
  body: string
  hint?: string
}

export const howSteps: Step[] = [
  {
    title: 'Type like you always do',
    body: 'Open Notepad, Word, Outlook, Teams, Pages, Mail or almost any app with a text box and write. Pencraft watches the field you are typing in and marks mistakes as you go. A small badge shows how many fixes are waiting.',
    hint: 'Underlines in colour: spelling, grammar, clarity, style.',
  },
  {
    title: 'Hover to review',
    body: 'Point at an underlined word. A small card opens beside it with the problem, the suggested fix and three choices: Accept, Dismiss, or Add to dictionary. Your cursor stays where it is; the card never takes focus.',
    hint: 'No selecting, no copying, no switching tabs.',
  },
  {
    title: 'Click to accept one fix',
    body: 'Accept replaces only the underlined word or phrase in place. Other fixes stay where they are and the pill count goes down. Your clipboard is untouched, and Ctrl+Z in the app still undoes the change.',
    hint: 'You choose every change; nothing is rewritten behind your back.',
  },
  {
    title: 'Stay in control',
    body: 'Click the pill to open the full review panel for the current field. Pause live checking from the tray, or pause just for the app in front of you. The tray menu and a clear shortcut fallback are always there.',
    hint: 'Optional fallback: select text and press Ctrl + Shift + Space.',
  },
]

export const installSteps: Step[] = [
  {
    title: 'Download the app',
    body: 'For Windows, get Pencraft-Setup.exe. For macOS, choose Pencraft-mac-arm64.zip on Apple Silicon (M1 or newer) or Pencraft-mac-x64.zip on an Intel Mac. Both are on the latest GitHub release. The download is small: the AI model is not bundled.',
    hint: 'Windows 10 or 11, 64-bit · macOS 13 or newer.',
  },
  {
    title: 'Pass the first-launch prompt',
    body: 'Pencraft is new and not yet code-signed. On Windows, if SmartScreen says “Windows protected your PC”, click More info, then Run anyway. On macOS, right-click (or Control-click) Pencraft in Applications, choose Open, then Open again. The build is the same file on the GitHub release page.',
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
    body: 'Small fixes matter in fast messages too. The pill stays out of the way and the card only appears when you hover a word.',
  },
  {
    tag: 'Applications',
    title: 'Cover letters and job forms',
    body: 'A second pair of eyes on the text that counts. Personalise the dictionary with names and terms so the underline only shows real mistakes.',
  },
  {
    tag: 'Browser',
    title: 'Gmail, Docs and online forms',
    body: 'The included browser extension brings the same underlines and fix card to web pages in Chrome, Edge, Brave, Arc and Opera.',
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
    question: 'Is Pencraft really free?',
    answer:
      'Yes. Pencraft is free to download and free for personal, educational and other non-commercial use under the PolyForm Noncommercial License 1.0.0. Business or commercial use needs a commercial license.',
  },
  {
    question: 'Do I have to select text or copy and paste?',
    answer:
      'No. Live checking reads the field you are typing in, underlines mistakes and lets you accept a fix with one click. Your clipboard is not touched and Ctrl+Z still works in the app. If an app does not support live checking, select text and press Ctrl + Shift + Space as a fallback.',
  },
  {
    question: 'Which apps does it work in?',
    answer:
      'Live checking works in apps that expose their text to the system accessibility layer, such as Notepad, Word, Outlook, Teams, Pages, Mail and many others. On Windows, mistakes get coloured underlines in place. On macOS, a small badge and a fix list appear beside the text box. For web pages, load the included browser extension in Chrome, Edge, Brave, Arc or Opera.',
  },
  {
    question: 'Does it work offline?',
    answer:
      'Yes. Built-in spelling, grammar and clarity checks run on your PC with Harper and Hunspell. No AI is needed for them, and there is an offline mode in Settings that keeps AI off entirely.',
  },
  {
    question: 'Is the AI model included in the installer?',
    answer:
      'No, the installer stays small. Light AI is a one-click download inside the app: the llama.cpp runtime and a Qwen2.5 1.5B model, about 1 GB, running on your CPU with no graphics card needed. You can cancel or remove it at any time.',
  },
  {
    question: 'Can Pencraft use AI I already have?',
    answer:
      'Yes. Sign in through your browser with a GitHub Copilot, Claude or ChatGPT account, with no API key to copy. You can also download Light AI once and run it offline on your CPU, or point Pencraft at a local server such as Ollama or LM Studio. Pencraft also finds API keys already in your environment and lets you connect any OpenAI-compatible endpoint by hand.',
  },
  {
    question: 'Does my writing leave my PC?',
    answer:
      'Built-in checks and Light AI run locally. There is no Pencraft account and no telemetry. Text is only sent to an external AI provider if you connect one yourself; with built-in checks only, nothing leaves your computer.',
  },
  {
    question: 'How do I uninstall Pencraft?',
    answer:
      'On Windows, open Settings → Apps → Installed apps, find Pencraft and choose Uninstall. On macOS, drag Pencraft from Applications to the Trash. To remove settings, your dictionary and any downloaded Light AI files too, delete %APPDATA%\\Pencraft on Windows or ~/Library/Application Support/Pencraft on macOS.',
  },
  {
    question: 'Does Pencraft update itself?',
    answer:
      'Yes. Open Settings → Software updates and choose Check for updates. Pencraft checks GitHub Releases. On Windows it downloads the official installer, checks it against the SHA-256 published with the release, then starts the installer and closes Pencraft so the update can finish. On macOS it tells you when a new version is out and links to the release page for the new zip. A quiet check also runs after the app starts, and the tray shows a note when an update is ready.',
  },
  {
    question: 'Where do I get the browser extension?',
    answer:
      'The extension is included in the installed app under resources\\extension (Windows) or Contents/Resources/extension (macOS). You can also download Pencraft-Extension.zip from the latest GitHub release and unzip it. Then open chrome://extensions or edge://extensions, turn on Developer mode, choose Load unpacked, pick the pencraft-extension folder, and paste your local bridge token from Pencraft Settings.',
  },
]
