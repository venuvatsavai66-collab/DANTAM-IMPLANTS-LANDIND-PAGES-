/**
 * NeuraChat – script.js
 * OpenAI ChatGPT-powered chatbot with full UI controls
 */

// ============================================================
// OPENAI API CONFIG
// ============================================================
const OPENAI_API_URL = 'https://api.openai.com/v1/chat/completions';

let apiKey            = '';
let selectedModel     = 'gpt-4o';
let systemPrompt      = 'You are NeuraChat, a helpful, friendly, and intelligent AI assistant. Be concise yet thorough. Use markdown formatting where helpful (bold, lists, code blocks). Keep responses engaging and conversational.';
let conversationHistory = []; // [{role, content}]

// ============================================================
// SIMPLE MARKDOWN RENDERER
// ============================================================
function renderMarkdown(text) {
  // 1. Protect fenced code blocks first
  const codeBlocks = [];
  let html = text.replace(/```(\w*)\n?([\s\S]*?)```/g, (_, lang, code) => {
    const placeholder = `%%CODEBLOCK_${codeBlocks.length}%%`;
    codeBlocks.push(`<pre><code class="lang-${lang}">${escapeHtml(code.trim())}</code></pre>`);
    return placeholder;
  });

  // 2. Inline code
  html = html.replace(/`([^`]+)`/g, (_, code) => `<code>${escapeHtml(code)}</code>`);

  // 3. Headings (order: h3 → h2 → h1 to avoid double-matching)
  html = html.replace(/^###\s+(.+)$/gm, '<h3 style="font-size:1rem;font-weight:700;margin:10px 0 4px;">$1</h3>');
  html = html.replace(/^##\s+(.+)$/gm,  '<h3 style="font-size:1.05rem;font-weight:700;margin:10px 0 4px;">$1</h3>');
  html = html.replace(/^#\s+(.+)$/gm,   '<h3 style="font-size:1.1rem;font-weight:700;margin:10px 0 6px;">$1</h3>');

  // 4. Blockquote
  html = html.replace(/^>\s+(.+)$/gm, '<blockquote style="border-left:3px solid #a78bfa;padding-left:12px;color:#94a3b8;margin:8px 0;">$1</blockquote>');

  // 5. Horizontal rule
  html = html.replace(/^---$/gm, '<hr style="border:none;border-top:1px solid rgba(255,255,255,0.1);margin:10px 0;">');

  // 6. Bold & Italic
  html = html.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  html = html.replace(/\*(.+?)\*/g, '<em>$1</em>');

  // 7. Unordered lists (bullet points only)
  html = html.replace(/^\s*[-•]\s+(.+)$/gm, '<li style="margin:3px 0;">$1</li>');

  // 8. Ordered lists (numbered)
  html = html.replace(/^\d+\.\s+(.+)$/gm, '<oli style="margin:3px 0;">$1</oli>');

  // 9. Wrap consecutive <li> items in <ul>
  html = html.replace(/(<li[^>]*>[\s\S]*?<\/li>\s*)+/g, m => `<ul style="padding-left:18px;margin:6px 0;">${m}</ul>`);

  // 10. Wrap consecutive <oli> items in <ol>
  html = html.replace(/(<oli[^>]*>[\s\S]*?<\/oli>\s*)+/g, m => {
    const items = m.replace(/<oli([^>]*)>/g, '<li$1>').replace(/<\/oli>/g, '</li>');
    return `<ol style="padding-left:18px;margin:6px 0;">${items}</ol>`;
  });

  // 11. Paragraph breaks
  html = html.replace(/\n{2,}/g, '</p><p style="margin:6px 0;">');

  // 12. Single line breaks
  html = html.replace(/\n/g, '<br>');

  // 13. Restore code blocks
  codeBlocks.forEach((block, i) => {
    html = html.replace(`%%CODEBLOCK_${i}%%`, block);
  });

  return html;
}

function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// ============================================================
// OPENAI API CALL (streaming)
// ============================================================
async function callOpenAI(messages, onChunk, onDone, onError) {
  try {
    const response = await fetch(OPENAI_API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: selectedModel,
        messages: messages,
        stream: true,
        temperature: 0.7,
        max_tokens: 1500,
      }),
    });

    if (!response.ok) {
      const err = await response.json().catch(() => ({}));
      const msg = err?.error?.message || `HTTP ${response.status}: ${response.statusText}`;
      onError(msg);
      return;
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer   = '';
    let fullText = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop(); // keep any incomplete trailing line

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || trimmed === 'data: [DONE]') continue;
        if (!trimmed.startsWith('data: ')) continue;
        try {
          const json  = JSON.parse(trimmed.slice(6));
          const delta = json.choices?.[0]?.delta?.content || '';
          if (delta) {
            fullText += delta;
            onChunk(fullText);
          }
        } catch (_) { /* ignore malformed SSE chunks */ }
      }
    }

    onDone(fullText);
  } catch (err) {
    onError(err.message || 'Network error. Check your connection.');
  }
}

// Validate API key with a lightweight models request
async function validateApiKey(key) {
  try {
    const res = await fetch('https://api.openai.com/v1/models', {
      headers: { 'Authorization': `Bearer ${key}` },
    });
    if (res.ok) return { ok: true };
    const data = await res.json().catch(() => ({}));
    return { ok: false, error: data?.error?.message || `Error ${res.status}` };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

// ============================================================
// UI CONTROLLER
// ============================================================
class ChatUI {
  constructor() {
    this.$messages        = document.getElementById('messagesList');
    this.$container       = document.getElementById('messagesContainer');
    this.$input           = document.getElementById('userInput');
    this.$sendBtn         = document.getElementById('sendBtn');
    this.$charCount       = document.getElementById('charCount');
    this.$typing          = document.getElementById('typingIndicator');
    this.$welcome         = document.getElementById('welcomeScreen');
    this.$sidebar         = document.getElementById('sidebar');
    this.$historyList     = document.getElementById('historyList');
    this.$clearBtn        = document.getElementById('clearBtn');
    this.$newChatBtn      = document.getElementById('newChatBtn');
    this.$themeToggle     = document.getElementById('themeToggle');
    this.$sidebarToggle   = document.getElementById('sidebarToggle');
    this.$settingsBtn     = document.getElementById('settingsBtn');
    this.$apiKeyHeaderBtn = document.getElementById('apiKeyHeaderBtn');

    // Modal elements
    this.$modal           = document.getElementById('apiModal');
    this.$modalClose      = document.getElementById('modalClose');
    this.$apiKeyInput     = document.getElementById('apiKeyInput');
    this.$modelSelect     = document.getElementById('modelSelect');
    this.$systemPrompt    = document.getElementById('systemPrompt');
    this.$saveApiBtn      = document.getElementById('saveApiBtn');
    this.$clearApiBtn     = document.getElementById('clearApiBtn');
    this.$apiStatus       = document.getElementById('apiStatus');
    this.$toggleVis       = document.getElementById('toggleVisibility');
    this.$eyeIcon         = document.getElementById('eyeIcon');
    this.$modelDot        = document.getElementById('modelDot');
    this.$modelBadgeLabel = document.getElementById('modelBadgeLabel');
    this.$apiKeyBtnLabel  = document.getElementById('apiKeyBtnLabel');

    this.isTyping = false;

    this.init();
  }

  init() {
    // Input events
    this.$input.addEventListener('input', () => { this.onInputChange(); this.autoResize(); });
    this.$input.addEventListener('keydown', (e) => this.onKeyDown(e));
    this.$sendBtn.addEventListener('click', () => this.sendMessage());

    // Sidebar & UI controls
    this.$sidebarToggle.addEventListener('click', () => this.toggleSidebar());
    this.$clearBtn.addEventListener('click', () => this.clearChat());
    this.$newChatBtn.addEventListener('click', () => this.newChat());
    this.$themeToggle.addEventListener('click', () => this.toggleTheme());

    // API Modal
    this.$settingsBtn.addEventListener('click', () => this.openModal());
    this.$apiKeyHeaderBtn.addEventListener('click', () => this.openModal());
    this.$modalClose.addEventListener('click', () => this.closeModal());
    this.$modal.addEventListener('click', (e) => { if (e.target === this.$modal) this.closeModal(); });
    this.$saveApiBtn.addEventListener('click', () => this.saveApiKey());
    this.$clearApiBtn.addEventListener('click', () => this.clearApiKey());
    this.$toggleVis.addEventListener('click', () => this.toggleKeyVisibility());

    // Suggestion cards
    document.querySelectorAll('.suggestion-card').forEach(card => {
      card.addEventListener('click', () => {
        this.$input.value = card.dataset.prompt;
        this.onInputChange();
        this.sendMessage();
      });
    });

    // Scroll FAB
    this.$container.addEventListener('scroll', () => this.onScroll());
    this.createScrollFAB();

    // Restore theme preference
    if (localStorage.getItem('neurachat-theme') === 'light') {
      document.body.classList.add('light-mode');
    }

    // Restore saved model & system prompt (never persist the API key)
    const savedModel = localStorage.getItem('neurachat-model');
    if (savedModel) {
      selectedModel = savedModel;
      this.$modelSelect.value = savedModel;
    }
    const savedSysPrompt = localStorage.getItem('neurachat-sysprompt');
    if (savedSysPrompt) {
      systemPrompt = savedSysPrompt;
      this.$systemPrompt.value = savedSysPrompt;
    }

    // Show modal automatically on first visit (no key yet)
    if (!apiKey) {
      setTimeout(() => this.openModal(), 800);
    }

    this.updateConnectionStatus(false);
    this.updateApiKeyBtn();
  }

  // ---- Input Handling ----
  onInputChange() {
    const len = this.$input.value.length;
    this.$charCount.textContent = `${len} / 2000`;
    this.$sendBtn.disabled = len === 0 || this.isTyping;
    this.$charCount.style.color = len > 1800 ? '#f87171' : '';
  }

  onKeyDown(e) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (!this.$sendBtn.disabled) this.sendMessage();
    }
  }

  autoResize() {
    this.$input.style.height = 'auto';
    this.$input.style.height = Math.min(this.$input.scrollHeight, 200) + 'px';
  }

  // ---- Send Message ----
  async sendMessage() {
    const text = this.$input.value.trim();
    if (!text || this.isTyping) return;

    // Require API key before sending
    if (!apiKey) {
      this.openModal();
      this.setApiStatus('⚠️ Please enter your OpenAI API key first to start chatting.', 'error');
      return;
    }

    // Hide welcome screen
    if (!this.$welcome.classList.contains('hidden')) {
      this.$welcome.classList.add('fade-out');
      setTimeout(() => this.$welcome.classList.add('hidden'), 300);
    }

    // Append user bubble
    this.appendMessage('user', text);
    this.updateSessionTitle(text);
    conversationHistory.push({ role: 'user', content: text });

    // Reset input
    this.$input.value = '';
    this.$input.style.height = 'auto';
    this.onInputChange();

    // Show typing indicator
    this.setTyping(true);

    // Build full message array including system prompt
    const messages = [
      { role: 'system', content: systemPrompt },
      ...conversationHistory,
    ];

    // Create the streaming bot bubble
    const botBubbleEl = this.createStreamingBubble();

    callOpenAI(
      messages,
      // onChunk — called repeatedly as tokens arrive
      (streamedText) => {
        this.setTyping(false);
        botBubbleEl.innerHTML = renderMarkdown(streamedText) + '<span class="stream-cursor">▍</span>';
        this.scrollToBottom();
      },
      // onDone — called once streaming is complete
      (fullText) => {
        botBubbleEl.innerHTML = renderMarkdown(fullText);
        conversationHistory.push({ role: 'assistant', content: fullText });
        this.setTyping(false);
        this.scrollToBottom();
      },
      // onError — called on any API / network failure
      (errMsg) => {
        this.setTyping(false);
        botBubbleEl.innerHTML = `<span style="color:#f87171;">⚠️ Error: ${escapeHtml(errMsg)}</span>`;
        this.scrollToBottom();
      }
    );
  }

  // ---- Message Rendering ----
  appendMessage(role, text) {
    const isUser = role === 'user';
    const time   = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const uid    = Date.now() + Math.random();

    const msgEl = document.createElement('div');
    msgEl.className = `message ${isUser ? 'user-message' : 'bot-message'}`;

    const avatarEl = document.createElement('div');
    avatarEl.className = `msg-avatar ${isUser ? 'user-msg-avatar' : 'bot-msg-avatar'}`;
    avatarEl.innerHTML = isUser ? 'U' : this.botAvatarSVG(uid);
    if (isUser) avatarEl.textContent = 'U'; // use textContent so innerHTML doesn't run

    const contentEl = document.createElement('div');
    contentEl.className = 'msg-content';

    const bubbleEl = document.createElement('div');
    bubbleEl.className = `msg-bubble ${isUser ? 'user-bubble' : 'bot-bubble'}`;
    bubbleEl.innerHTML = isUser
      ? escapeHtml(text).replace(/\n/g, '<br>')
      : renderMarkdown(text);

    const metaEl = document.createElement('div');
    metaEl.className = 'msg-meta';
    metaEl.innerHTML = `<span>${time}</span>`;

    if (!isUser) {
      metaEl.appendChild(this.createCopyBtn(bubbleEl));
    }

    contentEl.appendChild(bubbleEl);
    contentEl.appendChild(metaEl);
    msgEl.appendChild(avatarEl);
    msgEl.appendChild(contentEl);
    this.$messages.appendChild(msgEl);
    this.scrollToBottom();
    return bubbleEl;
  }

  // Creates an empty bot bubble; content is filled by the streaming callbacks
  createStreamingBubble() {
    const uid    = Date.now() + Math.random();
    const time   = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    const msgEl = document.createElement('div');
    msgEl.className = 'message bot-message';

    const avatarEl = document.createElement('div');
    avatarEl.className = 'msg-avatar bot-msg-avatar';
    avatarEl.innerHTML = this.botAvatarSVG(uid);

    const contentEl = document.createElement('div');
    contentEl.className = 'msg-content';

    const bubbleEl = document.createElement('div');
    bubbleEl.className = 'msg-bubble bot-bubble';
    bubbleEl.innerHTML = '<span class="stream-cursor">▍</span>';

    const metaEl = document.createElement('div');
    metaEl.className = 'msg-meta';
    metaEl.innerHTML = `<span>${time}</span>`;
    // Copy button references the live bubble element
    metaEl.appendChild(this.createCopyBtn(bubbleEl));

    contentEl.appendChild(bubbleEl);
    contentEl.appendChild(metaEl);
    msgEl.appendChild(avatarEl);
    msgEl.appendChild(contentEl);
    this.$messages.appendChild(msgEl);
    this.scrollToBottom();
    return bubbleEl;
  }

  // Copy button — receives the bubble element so it always reads the latest text
  createCopyBtn(bubbleEl) {
    const btn = document.createElement('button');
    btn.className = 'copy-btn';
    btn.title = 'Copy';
    btn.innerHTML = this.copyBtnSVG();
    btn.addEventListener('click', () => {
      const textToCopy = bubbleEl.innerText || '';
      navigator.clipboard.writeText(textToCopy).then(() => {
        btn.classList.add('copied');
        btn.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`;
        setTimeout(() => {
          btn.classList.remove('copied');
          btn.innerHTML = this.copyBtnSVG();
        }, 2000);
      }).catch(() => {
        // Clipboard API may be blocked in some browsers/contexts
        btn.title = 'Copy failed – check browser permissions';
      });
    });
    return btn;
  }

  botAvatarSVG(uid) {
    // Use a sanitised uid string safe for use as an SVG gradient id
    const id = `g${String(uid).replace('.', '')}`;
    return `<svg viewBox="0 0 24 24" fill="none" width="22" height="22">
      <circle cx="12" cy="12" r="10" stroke="url(#${id})" stroke-width="1.5"/>
      <circle cx="9" cy="11" r="1.5" fill="url(#${id})"/>
      <circle cx="15" cy="11" r="1.5" fill="url(#${id})"/>
      <path d="M9 15s1.5 2 3 2 3-2 3-2" stroke="url(#${id})" stroke-width="1.5" stroke-linecap="round"/>
      <defs>
        <linearGradient id="${id}" x1="0" y1="0" x2="24" y2="24" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="#a78bfa"/>
          <stop offset="100%" stop-color="#60a5fa"/>
        </linearGradient>
      </defs>
    </svg>`;
  }

  copyBtnSVG() {
    return `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>`;
  }

  setTyping(active) {
    this.isTyping = active;
    this.$typing.classList.toggle('hidden', !active);
    this.$sendBtn.disabled = active || this.$input.value.trim() === '';
    if (active) this.scrollToBottom();
  }

  scrollToBottom() {
    setTimeout(() => {
      this.$container.scrollTo({ top: this.$container.scrollHeight, behavior: 'smooth' });
    }, 50);
  }

  onScroll() {
    const fab = document.getElementById('scrollFAB');
    if (!fab) return;
    const dist = this.$container.scrollHeight - this.$container.scrollTop - this.$container.clientHeight;
    fab.classList.toggle('hidden', dist < 120);
  }

  createScrollFAB() {
    const fab = document.createElement('button');
    fab.id = 'scrollFAB';
    fab.className = 'scroll-fab hidden';
    fab.title = 'Scroll to bottom';
    fab.setAttribute('aria-label', 'Scroll to bottom');
    fab.innerHTML = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>`;
    fab.addEventListener('click', () => this.scrollToBottom());
    this.$container.appendChild(fab);
  }

  // ---- Chat Management ----
  clearChat() {
    if (this.$messages.children.length === 0) return;
    this.$messages.innerHTML = '';
    conversationHistory = [];
    this.$welcome.classList.remove('hidden', 'fade-out');
    // Force reflow so animation replays
    void this.$welcome.offsetWidth;
    this.$welcome.style.animation = 'none';
    setTimeout(() => { this.$welcome.style.animation = ''; }, 10);
  }

  newChat() {
    this.clearChat();
    document.querySelectorAll('.history-item').forEach(el => el.classList.remove('active'));
    const newId = Date.now();
    const item  = document.createElement('li');
    item.className  = 'history-item active';
    item.dataset.id = newId;
    item.innerHTML  = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg><span>New Conversation</span>`;
    this.$historyList.prepend(item);
  }

  updateSessionTitle(firstMessage) {
    const active = this.$historyList.querySelector('.history-item.active span');
    if (active && active.textContent === 'New Conversation') {
      active.textContent = firstMessage.slice(0, 28) + (firstMessage.length > 28 ? '…' : '');
    }
  }

  // ---- Sidebar & Theme ----
  toggleSidebar() {
    if (window.innerWidth <= 768) {
      this.$sidebar.classList.toggle('mobile-open');
    } else {
      this.$sidebar.classList.toggle('collapsed');
    }
  }

  toggleTheme() {
    document.body.classList.toggle('light-mode');
    localStorage.setItem('neurachat-theme', document.body.classList.contains('light-mode') ? 'light' : 'dark');
  }

  // ---- API Modal ----
  openModal() {
    this.$modal.classList.add('open');
    setTimeout(() => this.$apiKeyInput.focus(), 200);
    if (apiKey) this.$apiKeyInput.value = apiKey;
    this.$apiStatus.className = 'api-status';
    this.$apiStatus.textContent = '';
  }

  closeModal() {
    this.$modal.classList.remove('open');
  }

  toggleKeyVisibility() {
    const isPass = this.$apiKeyInput.type === 'password';
    this.$apiKeyInput.type = isPass ? 'text' : 'password';
    this.$eyeIcon.innerHTML = isPass
      ? `<path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/>`
      : `<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>`;
  }

  setApiStatus(msg, type) {
    this.$apiStatus.className = `api-status ${type}`;
    this.$apiStatus.textContent = msg;
  }

  async saveApiKey() {
    const key = this.$apiKeyInput.value.trim();
    if (!key) {
      this.setApiStatus('⚠️ Please enter an API key.', 'error');
      return;
    }
    if (!key.startsWith('sk-')) {
      this.setApiStatus('⚠️ Invalid key format. OpenAI keys start with "sk-".', 'error');
      return;
    }

    this.setApiStatus('🔄 Verifying your API key…', 'loading');
    this.$saveApiBtn.disabled = true;

    const result = await validateApiKey(key);
    this.$saveApiBtn.disabled = false;

    if (result.ok) {
      apiKey        = key;
      selectedModel = this.$modelSelect.value;
      const customSysPrompt = this.$systemPrompt.value.trim();
      if (customSysPrompt) systemPrompt = customSysPrompt;

      // Persist model & prompt (never the key)
      localStorage.setItem('neurachat-model',     selectedModel);
      localStorage.setItem('neurachat-sysprompt', systemPrompt);

      this.setApiStatus(`✅ Connected! Using ${selectedModel}.`, 'success');
      this.updateConnectionStatus(true);
      this.updateApiKeyBtn();
      setTimeout(() => this.closeModal(), 1500);
    } else {
      this.setApiStatus(`❌ ${result.error}`, 'error');
      this.updateConnectionStatus(false);
    }
  }

  clearApiKey() {
    apiKey = '';
    this.$apiKeyInput.value = '';
    this.$apiStatus.className = 'api-status';
    this.$apiStatus.textContent = '';
    this.updateConnectionStatus(false);
    this.updateApiKeyBtn();
    this.setApiStatus('🗑️ API key cleared.', 'error');
  }

  updateConnectionStatus(connected) {
    this.$modelDot.className        = 'model-dot ' + (connected ? 'connected' : 'disconnected');
    this.$modelBadgeLabel.textContent = connected ? selectedModel : 'No API Key';
  }

  updateApiKeyBtn() {
    if (apiKey) {
      this.$apiKeyBtnLabel.textContent          = '✓ Connected';
      this.$apiKeyHeaderBtn.style.color         = '#4ade80';
      this.$apiKeyHeaderBtn.style.borderColor   = 'rgba(74,222,128,0.4)';
    } else {
      this.$apiKeyBtnLabel.textContent          = 'Set API Key';
      this.$apiKeyHeaderBtn.style.color         = '';
      this.$apiKeyHeaderBtn.style.borderColor   = '';
    }
  }
}

// ============================================================
// STREAMING CURSOR STYLE  (injected once, safely inside module scope)
// ============================================================
(function injectStyles() {
  const style = document.createElement('style');
  style.textContent = `
    .stream-cursor {
      display: inline-block;
      animation: cursorBlink 0.7s ease-in-out infinite;
      color: #a78bfa;
      font-weight: 100;
    }
    @keyframes cursorBlink {
      0%, 100% { opacity: 1; }
      50%       { opacity: 0; }
    }
  `;
  document.head.appendChild(style);
})();

// ============================================================
// BOOT
// ============================================================
document.addEventListener('DOMContentLoaded', () => {
  window.chatUI = new ChatUI();
});
