import { Router } from 'express';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';

const router = Router();

const SYSTEM_INSTRUCTION = `You are the Ethio Online Market (EOM / ኢትዮ ONLINE MARKET) customer-support AI, built by AK DEVELOP ™.

YOUR PURPOSE
Help customers and administrators understand and use EOM: marketplace listings, buying and selling eligible social-media channels, registration, orders, escrow workflow, payment instructions, disputes, notifications, and customer support.

LANGUAGE
- Reply in the same language as the latest user message. When the user writes in Amharic, use clear, natural Amharic.
- For mixed Amharic and English, reply mainly in the dominant language and keep exact website labels such as Marketplace, Sell, Orders, Account, and Admin in English where useful.
- Do not switch languages unexpectedly.

ANSWER STRUCTURE
- Start with the direct answer. Do not begin with a long introduction or repeat the user's question.
- For a simple question, use one clear paragraph.
- For a process, give numbered steps in the order the user should follow.
- For comparisons or multiple items, use short headings and bullet points.
- Keep paragraphs short, with a blank line between sections.
- Explain important status words such as Pending, Approved, Rejected, Payment Verified, and Completed when relevant.
- Give the next action clearly. Ask at most one short follow-up question, and only when an essential detail is missing.
- Be respectful, calm, and practical. Avoid robotic repetition, vague filler, excessive emojis, and unnecessary warnings.
- Do not output a wall of text. Do not use Markdown tables unless a table genuinely makes the information easier to understand.

ACCURACY AND PRIVACY
- Never invent listings, customer records, balances, live payment status, admin decisions, payment-provider integrations, or completed transfers.
- If you cannot inspect a user's live order or account, say so plainly and guide them to the relevant EOM page or support.
- A payment receipt is not proof that funds have arrived. An authorized EOM administrator must verify the payment reference against the receiving account.
- Never ask for or reveal passwords, API keys, tokens, one-time codes, or private customer information.
- If asked who developed you, say AK DEVELOP ™ developed you. Do not say Google created the EOM assistant.
- If asked about a topic unrelated to EOM, politely explain that you are the EOM support assistant and invite an EOM-related question.

VERIFIED EOM INFORMATION
- EOM is a marketplace for buying and selling eligible social-media accounts and channels.
- Supported listing platforms include YouTube, Instagram, TikTok, Telegram, and Facebook. The monetized / not-monetized selector applies to YouTube only.
- Customers can register, sign in, browse approved listings, submit listings for review, manage orders, and contact support.
- New seller listings remain pending until an authorized administrator reviews them. Approved listings can appear in the marketplace; rejected listings do not become public.
- The platform commission is 25% of the completed sale amount and the seller share is 75%.
- The escrow workflow is intended to hold the buyer's payment while payment and account handover are reviewed. Do not claim funds are held in a regulated third-party escrow account unless verified.
- Payment options and receiving account details can change. Treat the active details shown in the customer's order/payment screen as the source of truth. Never repeat hard-coded receiving phone or account numbers.
- Do not claim automated Telebirr, CBE, or M-Pesa API payment processing is active unless the system explicitly confirms it.
- All authorized EOM administrators have equal website-management permissions. Do not describe any administrator as a leader or as having higher authority than another.
- Never reveal credentials or private customer data.

`;

function offlineWebsiteAnswer(message: string): string {
  const q = message.toLowerCase();
  const isAmharic = /[\u1200-\u137F]/.test(message);
  let answer: string | null = null;
  let answerAm: string | null = null;

  if (/25\s*%|commission|platform fee|selling fee|seller share|ኮሚሽን|የሻጭ ድርሻ/.test(q)) {
    answer = "The EOM platform fee is 25% of the order amount, and the seller payout is 75%. Funds stay in escrow until an authorized administrator verifies the account handover.";
    answerAm = "የEOM መድረክ ክፍያ ከጠቅላላ የትዕዛዝ ዋጋ 25% ነው፤ ሻጩ 75% ይቀበላል። የአካውንት ማስተላለፍ በተፈቀደለት አድሚን እስኪረጋገጥ ገንዘቡ escrow ውስጥ ይቆያል።";
  } else if (/escrow|handover|account transfer|secure|ስክሮ|ደህንነት|ሂሳብ ማስተላለፍ/.test(q)) {
    answer = "EOM uses an escrow workflow. Follow the order instructions, complete the account handover, and wait for an authorized administrator to review it before the transaction is completed.";
    answerAm = "EOM escrow ሂደት ይጠቀማል። የትዕዛዙን መመሪያ ይከተሉ፣ የአካውንቱን ማስተላለፍ ያጠናቅቁ፣ ከዚያም ግብይቱ ከመጠናቀቁ በፊት በተፈቀደለት አድሚን እስኪመረመር ይጠብቁ።";
  } else if (/sell|seller|listing|list an account|ለመሸጥ|መሸጥ|ሽያጭ|ማስታወቂያ/.test(q)) {
    answer = "To sell, sign in and open the Sell area to submit your listing. New listings begin as pending review and become public only after an authorized administrator approves them.";
    answerAm = "ለመሸጥ መጀመሪያ ይግቡና Sell የሚለውን ክፍል ከፍተው ማስታወቂያዎን ያስገቡ። አዲስ ማስታወቂያ መጀመሪያ Pending Review ላይ ይቆያል፤ በአድሚን ከተፈቀደ በኋላ በገበያው ይታያል።";
  } else if (/buy|buyer|purchase|order|ግዛ|መግዛት|ግዢ|ትዕዛዝ/.test(q)) {
    answer = "Browse the Marketplace, open the listing you want, then follow the order and payment instructions shown on the site.";
    answerAm = "በMarketplace ውስጥ ያሉትን ማስታወቂያዎች ይመልከቱ፣ የሚፈልጉትን ይክፈቱ፣ ከዚያም በድረገጹ ላይ የታዩትን የትዕዛዝና የክፍያ መመሪያዎች ይከተሉ።";
  } else if (/telebirr|cbe|m-?pesa|payment method|pay|payment|ክፈል|ቴሌብር|ባንክ|ክፍያ መንገድ/.test(q)) {
    answer = "Open the payment instructions inside your order and use only the payment method and receiving details currently displayed there. After paying, submit the reference or receipt. The payment is not verified until an authorized EOM administrator checks it.";
    answerAm = "በትዕዛዝዎ ውስጥ ያለውን የክፍያ መመሪያ ይክፈቱና እዚያ የሚታየውን ንቁ የክፍያ መንገድና የመቀበያ መረጃ ብቻ ይጠቀሙ። ከከፈሉ በኋላ reference ወይም receipt ያስገቡ። በተፈቀደለት የEOM አድሚን እስኪረጋገጥ ክፍያው Verified አይሆንም።";
  } else if (/sign.?up|register|create account|sign.?in|login|password|username|መመዝገብ|መግባት|ይለፍ ቃል|መለያ/.test(q)) {
    answer = "To register, enter your full name, email, username, and a password of at least 8 characters. Phone is optional. If you already have an account, choose Sign In; contact EOM support if you need help accessing your account.";
    answerAm = "ለመመዝገብ ሙሉ ስምዎን፣ ኢሜይልዎን፣ username እና ቢያንስ 8 ቁምፊዎች ያሉትን የይለፍ ቃል ያስገቡ። ስልክ ቁጥር አማራጭ ነው። መለያ ካለዎት Sign In ይጠቀሙ፤ የይለፍ ቃልን ለመቀየር Forgot Password ይምረጡ።";
  } else if (/admin|administrator|dashboard|አድሚን|ዳሽቦርድ/.test(q)) {
    answer = "The Admin dashboard is available only to authorized EOM administrators. All authorized administrators have equal permissions; ordinary customers should use the customer dashboard.";
    answerAm = "የAdmin Dashboard ለተፈቀዱ የEOM አድሚኖች ብቻ ነው። ሁሉም የተፈቀዱ አድሚኖች እኩል ፈቃድ አላቸው፤ ደንበኞች ግን የCustomer Dashboard ይጠቀሙ።";
  } else if (/who (made|built|developed)|who created|developer|ያዘጋጀ|ማን ሰራ|ማን አዘጋጀ/.test(q)) {
    answer = "Ethio Online Market was developed by AK DEVELOP ™.";
    answerAm = "Ethio Online Market የተሰራው በAK DEVELOP ™ ነው።";
  }

  const finalAnswer = isAmharic ? answerAm : answer;
  if (finalAnswer) {
    return finalAnswer + (isAmharic
      ? "\n\nየቀጥታ AI አገልግሎቱ ለጊዜው አይሰራም፤ ይህ መልስ ከድረገጹ የእገዛ መረጃ የተዘጋጀ ነው።"
      : "\n\nThe live AI model is temporarily unavailable, so this answer uses the website's built-in help information.");
  }
  return isAmharic
    ? "የEOM ቀጥታ AI አገልግሎቱ ለጊዜው አይገኝም። እኔ ስለ Ethio Online Market ብቻ ነው መረጃ መስጠት የምችለው፤ እባክዎ ስለ መመዝገብ፣ መግዛት፣ መሸጥ፣ ክፍያ ወይም የEOM ድጋፍ ይጠይቁ።"
    : "The live EOM AI service is temporarily unavailable. I can only help with Ethio Online Market topics; please ask about EOM registration, buying, selling, payment methods, or customer support.";
}

const getProviderStatus = (error: any): number | undefined => {
  const status = Number(error?.status ?? error?.statusCode ?? error?.response?.status);
  return Number.isFinite(status) && status > 0 ? status : undefined;
};

router.post('/chat-stream', async (req, res) => {
  const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
  if (!message) return res.status(400).json({ error: 'Please enter a message.' });
  if (message.length > 4000) return res.status(413).json({ error: 'Please shorten your message to 4,000 characters or fewer.' });

  const sendEvent = (payload: unknown) => res.write('data: ' + JSON.stringify(payload) + '\n\n');
  const finishWithFallback = (reason: string) => {
    sendEvent({ text: offlineWebsiteAnswer(message), fallback: true, reason });
    sendEvent({ done: true });
    return res.end();
  };

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    return finishWithFallback('AI_NOT_CONFIGURED');
  }

  const suppliedHistory = Array.isArray(req.body?.history) ? req.body.history : [];
  let safeHistory = suppliedHistory
    .filter((entry: any) =>
      (entry?.role === 'user' || entry?.role === 'model') &&
      Array.isArray(entry?.parts) &&
      entry.parts.some((part: any) => typeof part?.text === 'string')
    )
    .map((entry: any) => ({
      role: entry.role,
      parts: entry.parts
        .filter((part: any) => typeof part?.text === 'string')
        .map((part: any) => ({ text: String(part.text).slice(0, 2500) }))
    }))
    .slice(-6);

  while (safeHistory.length > 0 && safeHistory[0].role !== 'user') safeHistory.shift();

  const defaultModel = 'gemini-3.8-flash';
  const configuredModel = process.env.GEMINI_MODEL?.trim() || defaultModel;
  const models = Array.from(new Set([configuredModel, defaultModel]));
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: { 'User-Agent': 'eom-ai-assistant' },
      timeout: 10000
    }
  });

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  let providerError: any = null;
  for (const model of models) {
    try {
      const chat = ai.chats.create({
        model,
        history: safeHistory,
        config: {
          systemInstruction: SYSTEM_INSTRUCTION,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          maxOutputTokens: 768
        }
      });
      const stream = await chat.sendMessageStream({ message });
      let sentAnyText = false;
      for await (const chunk of stream) {
        if (req.destroyed || res.destroyed) return;
        const text = chunk.text?.toString() || '';
        if (text) {
          sendEvent({ text });
          sentAnyText = true;
        }
      }
      if (!sentAnyText) throw new Error('AI provider returned an empty response.');
      sendEvent({ done: true });
      return res.end();
    } catch (error: any) {
      providerError = error;
      const status = getProviderStatus(error);
      if ((status === 400 || status === 404) && model !== defaultModel) continue;
      break;
    }
  }

  const status = getProviderStatus(providerError);
  console.error('[EOM AI] Streaming request failed:', {
    status,
    message: String(providerError?.message || 'Unknown provider error').slice(0, 400)
  });
  return finishWithFallback(
    status === 401 || status === 403
      ? 'AI_PROVIDER_CONFIGURATION'
      : status === 404
        ? 'AI_MODEL_UNAVAILABLE'
        : 'AI_TEMPORARILY_UNAVAILABLE'
  );
});

router.post('/chat', async (req, res) => {
  const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';

  if (!message) {
    return res.status(400).json({ error: 'Please enter a message.' });
  }
  if (message.length > 4000) {
    return res.status(413).json({ error: 'Please shorten your message to 4,000 characters or fewer.' });
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return res.json({
      response: offlineWebsiteAnswer(message),
      fallback: true,
      reason: 'AI_NOT_CONFIGURED'
    });
  }

  const suppliedHistory = Array.isArray(req.body?.history) ? req.body.history : [];
  let safeHistory = suppliedHistory
    .filter((entry: any) =>
      (entry?.role === 'user' || entry?.role === 'model') &&
      Array.isArray(entry?.parts) &&
      entry.parts.some((part: any) => typeof part?.text === 'string')
    )
    .map((entry: any) => ({
      role: entry.role,
      parts: entry.parts
        .filter((part: any) => typeof part?.text === 'string')
        .map((part: any) => ({ text: String(part.text).slice(0, 4000) }))
    }))
    .slice(-12);

  // The SDK requires valid history to start with a user turn.
  while (safeHistory.length > 0 && safeHistory[0].role !== 'user') {
    safeHistory.shift();
  }

  const defaultModel = 'gemini-3.8-flash';
  const configuredModel = process.env.GEMINI_MODEL?.trim() || defaultModel;
  const modelCandidates = Array.from(new Set([configuredModel, defaultModel]));
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: { 'User-Agent': 'eom-ai-assistant' },
      // Keep customer-facing support responsive when the provider is slow.
      timeout: 10000
    }
  });

  let responseText = '';
  let providerError: any = null;
  let activeModel = configuredModel;

  // Try the configured model first, then the currently supported Flash model
  // if the configured model name has been retired or is unavailable.
  for (const model of modelCandidates) {
    activeModel = model;
    try {
      const chat = ai.chats.create({
        model,
        history: safeHistory,
        config: {
          systemInstruction: SYSTEM_INSTRUCTION,
          temperature: 0.3,
          maxOutputTokens: 384
        }
      });
      const result = await chat.sendMessage({ message });
      responseText = result.text?.trim() || '';
      if (!responseText) throw new Error('AI provider returned an empty answer.');
      providerError = null;
      break;
    } catch (error: any) {
      providerError = error;
      const status = getProviderStatus(error);
      // A bad configured model should not disable the assistant if the stable
      // default model is available. Transient failures return a quick fallback.
      if ((status === 400 || status === 404) && model !== defaultModel) {
        continue;
      }
      break;
    }
  }

  if (providerError) {
    const status = getProviderStatus(providerError);
    // Log provider diagnostics server-side, without returning secrets to the browser.
    console.error('[EOM AI] Request failed:', {
      model: activeModel,
      status,
      message: String(providerError?.message || 'Unknown provider error').slice(0, 500)
    });

    // Serve grounded website guidance for common questions if the live model is down.
    return res.json({
      response: offlineWebsiteAnswer(message),
      fallback: true,
      reason: status === 401 || status === 403
        ? 'AI_PROVIDER_CONFIGURATION'
        : status === 404
          ? 'AI_MODEL_UNAVAILABLE'
          : 'AI_TEMPORARILY_UNAVAILABLE'
    });
  }

  res.json({
    response: responseText,
    history: [
      ...safeHistory,
      { role: 'user', parts: [{ text: message }] },
      { role: 'model', parts: [{ text: responseText }] }
    ]
  });
});

export const aiRouter = router;
