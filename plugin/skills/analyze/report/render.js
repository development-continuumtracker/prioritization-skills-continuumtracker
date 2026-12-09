// render.js: the last script of report.html. It reads what collect.js collected, checks the data files,
// checks the AI agent's text against the data, fills the page and draws the charts as SVG.
// Plain JavaScript, no library. Every text goes into the page with textContent, never innerHTML,
// and no element gets a style attribute (the page's Content-Security-Policy blocks inline styles).
'use strict';

(function () {
  const TEMPLATE_VERSION = 'template@1';
  const SUPPORTED_DATA_VERSIONS = ['report@1'];
  const SUPPORTED_TEXT_VERSIONS = ['analysis@1', 'decision@1'];
  // The JSON Schema keywords the validator below supports. A schema with any other keyword fails V1.
  const SCHEMA_KEYWORDS = [
    '$schema', '$defs', '$ref', 'type', 'properties', 'required', 'additionalProperties', 'items',
    'minItems', 'maxItems', 'minLength', 'maxLength', 'pattern', 'enum', 'const', 'anyOf',
    'minimum', 'maximum', 'description',
  ];
  // The stored items get_problem_context serves to the agent (V19 counts companies over these only).
  const MARKET_SERVED_MAX = 25;
  // The rule values "How Continuum decides" prints. `assumptionShare` is the V5 limit this page enforces itself; the
  // others are the server's thresholds, repeated here only to print them.
  // A test keeps every value equal to the server's. The window length comes from the data.
  const RULE_VALUES = {
    assumptionShare: 0.3,
    curveMinAdded: 2,
    customerStrongSessions: 5,
    customerRecentDays: 180,
    customerModerateSessions: 2,
    marketStrongCompanies: 3,
    marketRecentMonths: 24,
  };
  const SVG_NS = 'http://www.w3.org/2000/svg';
  // The chapter numbers: the summary, the evidence, how this was produced, how Continuum decides.
  const CHAPTER_NUMBERS = { a: '1', b: '2', c: '3', d: '4' };
  const CHAT_TYPES = [
    'general', 'marketing', 'market_traction', 'user_problem', 'market_size', 'feature_look_and_feel',
    'business_model', 'presentation',
  ];

  // Every user-facing string of the page that does not come from the data. No colons in sentences.
  const STRINGS = {
    // What the document is: the title of page 1 and the running header of every page.
    docTitle: { analyze: 'Opportunity analysis', typed: 'Problem analysis', decide: 'Decision' },
    problemStatement: 'Problem statement',
    problemStatements: 'Problem statements',
    status: { ready: 'Ready', hypothesis: 'Hypothesis', needs_review: 'Needs review', insufficient: 'Insufficient evidence' },
    // The state named in the recommendation card ("Report status" and its badge), which links to its explanation.
    statusLabel: 'Report status',
    decidesLink: 'How Continuum decides',
    // The status lines in the recommendation card. A status text with no "what would change it" sentence
    // shows the dash.
    statusCols: ['Why', 'What would change it'],
    noChange: '–',
    // The label of every chapter, section and data point: the key's two boxes in the badge style, with a few
    // words where the source is not obvious.
    tags: { predictable: 'Predictable', oneOff: 'One-off' },
    tagNotes: {
      live: 'from a live market search',
      chat: 'from the chat with you',
      code: 'from your code',
      settings: 'from your product settings',
    },
    // The Predictable line of the key, built from the parts the data really holds.
    keyPredictable: {
      parts: { traction: 'traction', existing: 'existing solutions', customer: 'customer evidence', numbers: 'the numbers' },
      line: '{parts} are your saved data in the app, the same on every run with the same data.',
      lineFor: 'For {letters}, {parts} are your saved data in the app, the same on every run with the same data.',
      and: 'and',
      missing: {
        traction: 'The traction curve could not be read.',
        not_computed: 'The existing-solutions curve is not calculated in the app yet.',
        not_applicable: "The existing-solutions curve can't be calculated for this problem.",
        unavailable: 'The existing-solutions curve could not be read.',
      },
      missingFor: 'For {letters}, {missing}',
    },
    backlog: {
      'data-driven': 'Data-driven opportunity',
      manual: 'Manual opportunity',
      automatic: 'Automatic opportunity',
      typed: 'Typed problem',
    },
    state: { open: 'Open', shipped: 'Shipped', archived: 'Archived' },
    traction: 'Traction',
    existingSolutions: 'Existing solutions',
    marketEvidence: 'Market evidence',
    customerEvidence: 'Customer evidence',
    filesTile: 'Needed code changes',
    filesListed: 'Listed by the AI agent, not checked by Continuum.',
    filesNone: 'No code was read',
    filesOne: '1 file',
    filesMany: '{n} files',
    situation: 'Situation',
    recommendation: 'Recommendation',
    mainRisk: 'Main risk',
    excluded: 'Not included',
    nextStep: 'Next step',
    followsPattern: 'Follows the market pattern',
    // What a market pattern is, with a link to the patterns.
    patternExplain: 'A market pattern is one way that several existing solutions solve this problem, see',
    novel: 'A new approach, not seen in the saved research.',
    // The sentence next to the status on page 1. What it means for this report and what would change it.
    statusMeaning: {
      ready: 'A curve is rising and the key texts passed their checks. It becomes a Hypothesis if no curve rises any more.',
      hypothesis: {
        weak: 'Neither curve is rising, so this is an idea to test, not a case to build yet. It becomes Ready once traction or existing solutions rise.',
        typed: 'No market check was run, so there is no existing-solutions curve, and a typed problem without a market check is always a Hypothesis. It can become Ready after a market check finds rising existing solutions.',
        existing: "The existing-solutions curve is not calculated, so the curves can't make a case. It becomes Ready once that curve is calculated in the app and a curve rises.",
        not_applicable: "The existing-solutions curve can't be calculated for this problem, so the curves can't make a case and it stays a Hypothesis.",
        traction: "The traction curve could not be read, so the curves can't make a case. It becomes Ready once both curves are read and one of them rises.",
      },
      needs_review: 'A check hid a key text, so read the warning box before you act. It returns to Ready or Hypothesis once the AI agent fixes the text and the checks pass.',
      insufficient: 'More than {limit} percent of the counted claims are assumptions, so no recommendation is shown. It changes once the AI agent backs more claims with evidence.',
      decideReady: "At least one candidate's curves make a case, and the decision passed its checks. It becomes a Hypothesis if no candidate's curve rises any more.",
      decideHypothesis: "No candidate's curves make a case yet, so nothing is chosen to build. It becomes Ready once a candidate's traction or existing solutions rise.",
    },
    assumption: 'Assumption',
    confidenceMarket: 'Market evidence {v}.',
    confidenceCustomer: 'Customer evidence {v}.',
    assumptionsNone: 'No assumptions.',
    assumptionsOne: '1 assumption.',
    assumptionsMany: '{n} assumptions.',
    sinceTitle: 'Since the last analysis ({date})',
    sinceQuotes: '{n} new {quotes} from {m} new customer {sessions}.',
    sinceQuotesOnly: '{n} new {quotes}.',
    sinceMarket: '{n} new saved existing {solutions}.',
    sinceCurve: 'The curve verdict changed from {old} to {new}.',
    sinceCustomer: 'Customer evidence changed from {old} to {new}.',
    sinceMarketVerdict: 'Market evidence changed from {old} to {new}.',
    sinceNothing: 'Nothing in the data changed.',
    newBadge: 'New',
    partBTitle: 'Evidence in detail',
    partBIntro: 'Everything Continuum read for this problem, and the full text of the AI agent. How Continuum decides, at the end, explains every state word.',
    problemHeading: 'The problem',
    statementFrom: {
      pain_point: 'The problem statement as saved in the app.',
      signal_original: 'The opportunity as it was first written in the app.',
      typed: 'The problem in the words it was given.',
    },
    openInApp: 'Open in Continuum Tracker',
    // An empty chart draws its grid with the data's "No data" label over it, and this reason under it.
    emptyChart: {
      typed: 'No existing solutions fit this problem yet, and a typed problem has no traction data because it is not in the app yet.',
      existing: 'The existing-solutions curve has no data for this problem yet.',
      traction: 'The traction curve has no data for this problem yet.',
      decide: 'None of these problems has data for this curve yet.',
      generic: 'There is no data for this chart yet.',
    },
    // The weekly activity: what each line is, the axis of each curve, and the axis label.
    weekly: {
      title: 'Weekly activity',
      existing: 'Existing solutions per week ({n} in total), left axis',
      ideas: 'Ideas per week ({n} in total), right axis',
      existingTitle: 'Existing solutions per week',
      ideasTitle: 'Ideas per week',
      caption: 'Each line shows how many were added per week, as a {weeks}-week moving average. Higher means busier.',
      axis: 'per week',
    },
    notesHeading: 'Notes on this opportunity',
    noteAdded: 'Added {date}',
    curvesHeading: 'The curves',
    windowCols: ['Curve', 'Total', 'Added recently', 'Added before', 'Direction', 'Basis', 'First week', 'Window end'],
    basis: { fit_checked: 'Saved research, checked by AI', search: 'Live market search' },
    tractionBasis: 'Linked ideas',
    customerHeading: 'Customer evidence',
    sessionLabel: 'Customer session',
    authorType: { external: 'Customer', internal: 'Your team', unknown: 'Author not known' },
    added: 'Added {date}',
    undated: 'Undated',
    sourceLabel: 'Source {s}',
    flagLabel: 'Contains instructions, treated as text',
    readFromText: 'Read from the text',
    readCompany: 'Company {c}',
    readSaidOn: 'Said on {d}',
    ideasHeading: 'Linked ideas',
    ideaStatus: { open: 'Open', satisfied: 'Satisfied' },
    noIdeas: 'No linked ideas.',
    explorationHeading: 'Exploration in Compare',
    chatCols: ['Conversation', 'Your messages'],
    timeSpent: 'Time spent exploring this opportunity, {m} minutes.',
    companyUnknown: 'Company not known',
    released: 'Released {date}',
    shippedLabel: 'What they shipped',
    painPointLabel: 'The problem it solves',
    sectorLabel: 'Sector',
    productLabel: 'Product',
    noStored: 'No saved existing solutions.',
    patternsHeading: 'Market patterns',
    whiteSpace: 'No pattern found. The AI agent sees white space.',
    gapsLabel: 'Gaps',
    codeHeading: 'From your code',
    codeGaps: 'What the code does not cover yet',
    goalsHeading: 'Product goals',
    vision: 'Vision',
    northStar: 'North star',
    goals: 'Goals',
    notSet: 'Not set',
    qaHeading: 'Questions and answers',
    noQa: 'No questions were asked.',
    optionsHeading: 'Options',
    recommendedBadge: 'Recommended',
    filesLabel: 'Files',
    notNowHeading: 'Not now',
    risksHeading: 'Risks and assumptions',
    noRisks: 'No risks listed.',
    nextStepsHeading: 'Next steps',
    collectHeading: 'Evidence to collect',
    partCTitle: 'How this was produced',
    versionsLine: 'Template {t}. Data {d}. Built by Continuum on {date}.',
    computedHeading: 'What Continuum computed',
    computedText: 'Every number, chart point, curve verdict and fixed sentence built from the saved data in Continuum Tracker was computed on its server. The same data gives the same numbers every time, the same as the app shows.',
    computedLive: 'The numbers built from a live market search depend on the queries and the items the AI agent chose, so a new run can differ.',
    agentHeading: 'What the AI agent wrote',
    agentText: 'The headline, the situation, the recommendation, the options, the market patterns, the risks and the code notes were written by the AI agent on your computer, so a new run can differ. Each sentence was checked against the data before it was shown.',
    renderHeading: 'What this page counted itself',
    renderList: [
      'The week dates of each chart, from its first week and number of weeks.',
      'The scaling of chart points to the page, the axis ticks and the month labels.',
      'The weekly activity, each week as the difference of two chart points, and its average over the window.',
      'The change of each curve in percent against the weeks before, from its two window counts.',
      'Page numbers.',
      'The time spent in minutes, from seconds.',
      'The number of assumptions on the confidence line.',
      'The number of files that would change, from the files the AI agent listed for the recommended option.',
      'The lines under Since the last analysis, from two checked data sets.',
      'The order of candidates in a decision, from the server numbers.',
      'The counts of checks below.',
    ],
    readHeading: 'What was read',
    notCheckedHeading: 'Not checked by Continuum',
    notCheckedList: [
      'Code paths, line ranges and code anchors.',
      'The number of files that would change.',
      'The safety of any test command.',
      'The answers the AI agent reported from the conversation. They can satisfy a check without anyone confirming the user said them.',
    ],
    codeSentence: 'Code was read by the AI agent on your computer and was not sent to Continuum or checked by it.',
    checksProve: 'The checks prove that cited words exist in the evidence, not that the evidence fully supports the claim.',
    checksHeading: 'Checks',
    checksCols: ['Result', 'Check', 'Where', 'Message'],
    checksSummary: '{p} passed, {f} failed, {n} notes, {s} skipped.',
    result: { pass: 'Passed', fail: 'Failed', note: 'Note', skipped: 'Skipped' },
    indexHeading: 'Index of cited items',
    indexNone: 'Nothing was cited.',
    kind: {
      quote: 'Quote', market: 'Existing solution', statement: 'Problem', curve: 'Curve', vision: 'Product',
      answer: 'Answer', code: 'Code',
    },
    answerAsReported: 'Answer as reported by the AI agent',
    // The final part. The rules state the values of RULE_VALUES and the data's window, so they never drift from the
    // code (a test compares them). Names are the words the report prints.
    decides: {
      title: 'How Continuum decides',
      intro: "The rules behind every state word in this report. Each row says whether it comes from the data, which is predictable, or from the AI agent's text, which is one-off.",
      kindPredictable: 'From the saved data in the app, the same as the app shows, and the same on every run with the same data.',
      kindOneOff: 'From a live market search the AI agent chose, or written by AI, so a new run can differ.',
      predictable: 'Predictable',
      oneOff: 'One-off',
      statesHeading: 'Report status',
      statesIntro: 'The recommendation card names one of these four states.',
      statesCols: ['Status', 'What it means', 'What changes it', 'Comes from'],
      states: {
        ready: 'Both curves were read and at least one of them is rising, so the curve verdict is a strong case, others are moving or market-led, and no check hid a key text. In a decision, at least one candidate meets this.',
        hypothesis: 'The curve verdict is weak, or there is no curve verdict because a curve is missing. A typed problem with no market check is always a Hypothesis. In a decision, every candidate meets this.',
        needs_review: 'A check hid the problem, the recommended option or the decision behind a warning box.',
        insufficient: 'More than {limit} percent of the counted claims are assumptions. No recommendation is shown.',
      },
      statesChange: {
        ready: 'It becomes a Hypothesis when no curve rises any more, and Needs review when a check hides a key text.',
        hypothesis: 'It becomes Ready once both curves can be read and traction or existing solutions rise. A typed problem needs a market check first.',
        needs_review: 'It returns to Ready or Hypothesis once the AI agent fixes the text and the checks pass.',
        insufficient: 'It changes once the AI agent backs more claims with evidence.',
      },
      directionsHeading: 'Curve directions',
      directionsCols: ['Direction', 'What it means'],
      directionNames: { rising: 'Rising', slowing: 'Slowing', flat: 'Flat', too_new: 'Too new', none: 'None', not_available: 'Not available' },
      directionRules: {
        rising: 'More are being added. At least {added} added in the last {weeks} weeks and no fewer than in the {weeks} weeks before.',
        slowing: 'Fewer are being added. At least {added} added in the {weeks} weeks before and fewer than half as many in the last {weeks} weeks.',
        flat: 'No clear change. Every case that is not Rising, Slowing, Too new or None.',
        too_new: 'Too early for a trend. The first one came less than {weeks} weeks ago.',
        none: 'Nothing was recorded.',
        not_available: 'The curve could not be read.',
      },
      directionsNote: 'The captions give the change in percent against the {weeks} weeks before, and say so plainly when nothing came in the weeks before. From the data, predictable.',
      verdictsHeading: 'Curve verdicts',
      verdictsCols: ['Curve verdict', 'What the two curves show', 'Comes from'],
      verdictNames: {
        strong_case: 'Strong case to build',
        market_moving: 'Real case, others are moving',
        market_led: 'Market-led case',
        weak: 'Weak case for now',
        not_available: 'No curve verdict',
      },
      verdicts: {
        strong_case: 'Traction is rising and existing solutions are not.',
        market_moving: 'Traction and existing solutions are both rising.',
        market_led: 'Existing solutions are rising and traction is not.',
        weak: 'Neither curve is rising.',
        not_available: "A curve is missing or not calculated, so the two curves can't be combined.",
      },
      fromData: 'The data, predictable',
      fromText: "The AI agent's text, one-off",
      typedNote: 'For a typed problem the existing-solutions curve comes from a one-off live market search, so its state and its curve verdict are one-off too.',
      wordsHeading: 'Other words',
      market: 'Market evidence. Strong means at least {companies} companies with an existing solution, one of them released in the last {months} months. Moderate means at least one company. White space means no existing solution was found. Not available means no company is known or the research could not be read. From the data, predictable, and for a typed problem from a one-off live market search.',
      customer: 'Customer evidence. Strong means at least {sessions} customer sessions, the newest added in the last {days} days. Moderate means at least {moderate} customer sessions. Thin means fewer, or only ideas from your own team. None means there is no customer data, as for a typed problem. From the data, predictable.',
      kindsLine: 'Opportunity kinds. Data-driven opportunities are discovered from the product data you connected. Manual opportunities are added by you, with their evidence in your notes. Automatic opportunities are AI-generated from market understanding. A typed problem was given in words and is not in the app yet. From the data, predictable.',
    },
    // Warning pages
    pageChecksum: 'A report data file is damaged or missing. Run the analysis again.',
    pageSet: 'The report data of the candidates does not belong together. Run the decision again.',
    pageVersion: 'This report template is older than the data. Update the Continuum skills.',
    pageSchema: 'The written text does not have the expected shape.',
    pageTitle: 'This report could not be printed',
    pageMore: 'The checks in the last part of this document say what failed.',
    // Warning boxes, by check code
    box: {
      UNKNOWN_EVIDENCE: 'This sentence is not shown because its citation could not be checked.',
      ANCHOR_MISMATCH: 'This sentence is not shown because its citation could not be checked.',
      OUT_OF_SCOPE_EVIDENCE: 'This sentence is not shown because it cites evidence of another candidate.',
      UNCITED_CLAIM: 'This sentence is not shown because it cites no evidence and is not marked as an assumption.',
      NUMBER_IN_TEXT: 'This text is not shown because it holds a number that does not come from the data.',
      UNKNOWN_FIGURE: 'This text is not shown because it names a figure that is not in the data.',
      WEAK_RECOMMENDATION: 'This reason is not shown because it cites fewer customer sessions than the data asks for.',
      MARKET_IGNORED: 'This text is not shown because it does not follow the market evidence.',
      UNBACKED_NOVEL: 'This reason is not shown because a new approach needs a customer quote or an answer behind it.',
      NOT_PRODUCT_SPECIFIC: 'This reason is not shown because it is not tied to your product, your code or your answers.',
      DOMINATED_CHOICE: 'This decision is not shown because another candidate is stronger on both curves and no reason was given.',
      NOW_NOT_ALLOWED: 'This decision is not shown because the curves do not allow building now.',
      CURVES_NOT_CITED: 'This text is not shown because it does not cite the curves.',
      HYPOTHESIS_SHAPE: 'The options are not shown because a hypothesis needs exactly one option and questions to collect evidence.',
    },
    twoPagesFail: 'The summary did not fit in two pages.',
  };

  // The English word lists of the text checks.
  const RULES = {
    vague: [
      'improve', 'improved', 'improves', 'improving', 'enhance', 'enhanced', 'enhances', 'optimize', 'optimise',
      'optimized', 'streamline', 'streamlined', 'leverage', 'robust', 'seamless', 'seamlessly', 'intuitive',
      'user-friendly', 'better', 'various', 'etc', 'tbd',
    ],
    quantity: ['most', 'many', 'majority', 'often', 'frequently', 'every customer', 'all users', 'percent', 'dozens', 'hundreds', 'thousands'],
  };

  const doc = document;
  // collect.js hands its store over once. When another script took it first, main() fails with RENDER_ERROR.
  const taken = typeof window.continuumTakeCollected === 'function' ? window.continuumTakeCollected() : null;
  const collected = taken || { schema: [], reports: [], texts: [], codeNotes: [], failures: [] };
  const checks = [];
  let checksTableBody = null;
  let checksSummaryNode = null;

  // ---------------------------------------------------------------- small helpers

  function $(id) {
    return doc.getElementById(id);
  }

  function h(tag, cls, text) {
    const node = doc.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function add(parent, child) {
    parent.appendChild(child);
    return child;
  }

  function txt(parent, text) {
    parent.appendChild(doc.createTextNode(String(text)));
  }

  function svg(tag, attrs) {
    const node = doc.createElementNS(SVG_NS, tag);
    Object.keys(attrs || {}).forEach((key) => node.setAttribute(key, String(attrs[key])));
    return node;
  }

  function fmt(value) {
    return Number(value).toLocaleString('en-US');
  }

  function sub(template, values) {
    return String(template).replace(/\{([a-z]+)\}/g, (match, key) => (key in values ? String(values[key]) : match));
  }

  const UNTRUSTED = /^<untrusted nonce="[A-Za-z0-9_-]+" kind="[a-z_]+">([\s\S]*)<\/untrusted>$/;

  // A data text without its <untrusted> wrapper. The text is still only ever inserted with textContent.
  function plain(value) {
    if (value === null || value === undefined) return '';
    const match = UNTRUSTED.exec(String(value));
    return match ? match[1] : String(value);
  }

  function norm(value) {
    return String(value).normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
  }

  function words(value) {
    const cleaned = String(value).replace(/\{figure:[^}]*\}/g, 'X').trim();
    return cleaned ? cleaned.split(/\s+/).length : 0;
  }

  function dateOnly(value) {
    return String(value || '').slice(0, 10);
  }

  // The href of an https URL that parses, else null.
  function httpsHref(url) {
    let parsed = null;
    try {
      parsed = url ? new URL(String(url)) : null;
    } catch (error) {
      parsed = null;
    }
    return parsed && parsed.protocol === 'https:' ? parsed.href : null;
  }

  // A link only for an https URL that parses; anything else is plain text.
  function linkOrText(url, label) {
    const href = httpsHref(url);
    if (href) {
      const link = h('a', null, label);
      link.setAttribute('href', href);
      return link;
    }
    return h('span', null, label);
  }

  // Parts that belong together, each on its own line (a line break between them, never a middle dot).
  function lines(node, parts) {
    parts.forEach((part, i) => {
      if (i) add(node, h('br'));
      if (part && part.nodeType) add(node, part);
      else txt(node, part);
    });
    return node;
  }

  // A lead word in the bold of the body and small styles (600), then the rest of the text in the regular weight.
  function leadText(lead, rest) {
    const node = h('span');
    add(node, h('span', 'lead', lead));
    if (rest) txt(node, ` ${rest}`);
    return node;
  }

  // ---------------------------------------------------------------- predictable or one-off

  // Predictable: the app's saved data, the same as the app shows and the same on every run with the same data.
  // One-off: a live market search the AI agent chose, and every text the AI wrote; a new run can differ.
  // The key under the recommendation card is the legend of the two words. Every chapter, section and data point
  // carries the same word in a small box next to its heading, with a few words where the source is not obvious.
  // A part with nothing predictable in it never carries the Predictable box, and a part with no data carries none.

  const PREDICTABLE = { kind: 'predictable', note: null };
  const ONE_OFF = { kind: 'one-off', note: null };
  const LIVE = { kind: 'one-off', note: STRINGS.tagNotes.live };

  // A label box; `start` when it starts its line.
  function tagNode(source, start) {
    const word = source.kind === 'predictable' ? STRINGS.tags.predictable : STRINGS.tags.oneOff;
    return h('span', `tag ${source.kind}${start ? ' tag-start' : ''}`, word);
  }

  // Appends the labels of a heading or cell: each source a box, then its words when it has some.
  function tagged(node, sources) {
    (sources || []).forEach((source) => {
      add(node, tagNode(source));
      if (source.note) add(node, h('span', 'tag-note', source.note));
    });
    return node;
  }

  // A text the AI agent wrote inside a predictable section starts with its own One-off box (a warning box stays as it is).
  function oneOffFirst(node) {
    if (node && node.className !== 'warning-box') {
      node.insertBefore(doc.createTextNode(' '), node.firstChild);
      node.insertBefore(tagNode(ONE_OFF, true), node.firstChild);
    }
    return node;
  }

  function isTyped(data) {
    return data.problem.kind === 'typed';
  }

  // The label of a candidate's own problem data: an opportunity's is saved in the app, a typed problem's is not.
  function ownSource(data) {
    return isTyped(data) ? ONE_OFF : PREDICTABLE;
  }

  // Whether a curve has data to draw.
  function hasCurve(data, which) {
    if (which === 'existing') return data.curves.existing_solutions.status === 'ready' && data.chart.existing_solutions.points.length > 0;
    return !isTyped(data) && data.curves.traction.status === 'ready' && data.chart.traction.points.length > 0;
  }

  // The label of an analysis chart ('existing', 'traction' or 'both'): none without data, else the source of the data.
  function curveSources(data, which) {
    const drawn = which === 'both' ? hasCurve(data, 'existing') || hasCurve(data, 'traction') : hasCurve(data, which);
    if (!drawn) return [];
    return [data.curves.existing_solutions.basis === 'search' && which !== 'traction' ? LIVE : PREDICTABLE];
  }

  function joinAnd(list) {
    if (list.length < 2) return list.join('');
    return `${list.slice(0, -1).join(', ')} ${STRINGS.keyPredictable.and} ${list[list.length - 1]}`;
  }

  function lettersOf(candidates) {
    return joinAnd(candidates.map((candidate) => candidate.letter));
  }

  // The labels of a decision part that holds several candidates: the candidates with saved data are predictable,
  // a typed candidate's is one-off; when the part mixes both, or covers only some candidates, each box names its letters
  // (the legend says which line is the live market search).
  function decideSources(candidates, has) {
    const own = candidates.filter((candidate) => !isTyped(candidate.data) && has(candidate.data));
    const typed = candidates.filter((candidate) => isTyped(candidate.data) && has(candidate.data));
    const whole = own.length + typed.length === candidates.length && (own.length === 0 || typed.length === 0);
    const out = [];
    if (own.length) out.push({ kind: 'predictable', note: whole ? null : lettersOf(own) });
    if (typed.length) out.push({ kind: 'one-off', note: whole ? STRINGS.tagNotes.live : lettersOf(typed) });
    return out;
  }

  // The predictable parts of one opportunity and the ones that are missing, from its curve statuses.
  function predictableParts(data) {
    const words = STRINGS.keyPredictable;
    const parts = [];
    const missing = [];
    if (data.curves.traction.status === 'ready') parts.push(words.parts.traction);
    else missing.push(words.missing.traction);
    const existing = data.curves.existing_solutions.status;
    if (existing === 'ready') parts.push(words.parts.existing);
    else missing.push(words.missing[existing] || words.missing.unavailable);
    parts.push(words.parts.customer, words.parts.numbers);
    return { parts: joinAnd(parts), missing };
  }

  // The Predictable line of the key: only what is true for this report. It names the predictable parts that
  // exist and says which one is missing and why. A decision says it per candidate when the candidates differ or one of
  // them is typed. With no opportunity among the candidates there is no Predictable line.
  function predictableLine(candidates) {
    const own = candidates.filter((candidate) => !isTyped(candidate.data));
    if (own.length === 0) return null;
    const words = STRINGS.keyPredictable;
    const groups = [];
    own.forEach((candidate) => {
      const parts = predictableParts(candidate.data);
      const key = JSON.stringify(parts);
      const group = groups.find((entry) => entry.key === key);
      if (group) group.list.push(candidate);
      else groups.push({ key, parts, list: [candidate] });
    });
    const named = candidates.length > 1 && (groups.length > 1 || own.length < candidates.length);
    const sentences = [];
    groups.forEach((group) => {
      const letters = lettersOf(group.list);
      if (named) sentences.push(sub(words.lineFor, { letters, parts: group.parts.parts }));
      else sentences.push(upperFirst(sub(words.line, { parts: group.parts.parts })));
      group.parts.missing.forEach((missing) => {
        sentences.push(named ? sub(words.missingFor, { letters, missing: lowerFirst(missing) }) : missing);
      });
    });
    return sentences.join(' ');
  }

  function upperFirst(value) {
    return value.charAt(0).toUpperCase() + value.slice(1);
  }

  function lowerFirst(value) {
    return value.charAt(0).toLowerCase() + value.slice(1);
  }

  // The app link of a candidate's saved data (a typed problem has none).
  function appUrlOf(data) {
    return data.problem.kind === 'typed' ? null : data.problem.app_url;
  }

  // The key, the legend of the two words: one line per part in the website's diagram style. Each line
  // starts with its word in a diagram box (Predictable the violet filled box, One-off the grey box), then the rest of the
  // part in the body size, and the app link after the predictable part when the data has an https app link. The
  // Predictable line is built from the data (`predictableLine`, null for none); the One-off line is the server's.
  function keyBlock(predictable, sentence, appUrl) {
    const node = h('div', 'key');
    const full = predictable ? `Predictable. ${predictable} ${sentence}` : String(sentence);
    full.split(/(?=Predictable\. |One-off\. )/).map((part) => part.trim()).filter(Boolean).forEach((part) => {
      const paragraph = add(node, h('p'));
      const match = /^(Predictable|One-off)\. ([\s\S]*)$/.exec(part);
      if (!match) {
        add(paragraph, h('span', 'key-text', part));
        return;
      }
      add(paragraph, h('span', `diagram-box ${match[1] === 'Predictable' ? 'predictable' : 'one-off'}`, match[1]));
      txt(paragraph, ' ');
      const rest = add(paragraph, h('span', 'key-text', match[2]));
      if (match[1] === 'Predictable' && httpsHref(appUrl)) {
        txt(rest, ' ');
        add(rest, linkOrText(appUrl, STRINGS.openInApp));
      }
    });
    return node;
  }

  // A chapter opener: a full-width violet rule, the product as the eyebrow, and the title with its chapter number.
  // Every chapter starts on a new page (report.css .part). Its labels are added once the chapter is built (chapterTags).
  function chapter(root, number, title, product) {
    const node = add(root, h('div', 'chapter'));
    add(node, h('div', 'chapter-rule'));
    if (product) add(node, h('p', 'eyebrow', product));
    const head = add(node, h('h1', 'chapter-title'));
    add(head, h('span', 'chapter-number', number));
    txt(head, title);
    return head;
  }

  // The labels of a chapter: every kind its sections carry, Predictable first.
  function chapterTags(head, root) {
    if (!head || !root) return;
    const kinds = new Set(Array.from(root.querySelectorAll('.tag')).map((node) => (node.classList.contains('predictable') ? 'predictable' : 'one-off')));
    ['predictable', 'one-off'].forEach((kind) => {
      if (kinds.has(kind)) add(head, tagNode({ kind }));
    });
  }

  function assumptionPercent() {
    return fmt(Math.round(RULE_VALUES.assumptionShare * 100));
  }

  // A candidate's letter in its own colour, the same in the charts, the legend and the side-by-side table.
  function letterChip(letter) {
    return h('span', `letter cand-${String(letter).toLowerCase()}`, letter);
  }

  // ---------------------------------------------------------------- SHA-256 (own UTF-8 encoding, no TextEncoder)

  const K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ];

  function utf8(text) {
    let length = 0;
    for (let i = 0; i < text.length; i += 1) {
      const code = text.codePointAt(i);
      if (code > 0xffff) i += 1;
      length += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
    }
    const bytes = new Uint8Array(length);
    let at = 0;
    for (let i = 0; i < text.length; i += 1) {
      const code = text.codePointAt(i);
      if (code > 0xffff) i += 1;
      if (code < 0x80) {
        bytes[at++] = code;
      } else if (code < 0x800) {
        bytes[at++] = 0xc0 | (code >> 6);
        bytes[at++] = 0x80 | (code & 63);
      } else if (code < 0x10000) {
        bytes[at++] = 0xe0 | (code >> 12);
        bytes[at++] = 0x80 | ((code >> 6) & 63);
        bytes[at++] = 0x80 | (code & 63);
      } else {
        bytes[at++] = 0xf0 | (code >> 18);
        bytes[at++] = 0x80 | ((code >> 12) & 63);
        bytes[at++] = 0x80 | ((code >> 6) & 63);
        bytes[at++] = 0x80 | (code & 63);
      }
    }
    return bytes;
  }

  function sha256(text) {
    const data = utf8(text);
    const bitLength = data.length * 8;
    const total = (((data.length + 9 + 63) >> 6) << 6);
    const padded = new Uint8Array(total);
    padded.set(data);
    padded[data.length] = 0x80;
    const view = new DataView(padded.buffer);
    view.setUint32(total - 8, Math.floor(bitLength / 0x100000000));
    view.setUint32(total - 4, bitLength >>> 0);
    const hash = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    const w = new Uint32Array(64);
    for (let offset = 0; offset < total; offset += 64) {
      for (let i = 0; i < 16; i += 1) w[i] = view.getUint32(offset + i * 4);
      for (let i = 16; i < 64; i += 1) {
        const a = w[i - 15];
        const b = w[i - 2];
        const s0 = ((a >>> 7) | (a << 25)) ^ ((a >>> 18) | (a << 14)) ^ (a >>> 3);
        const s1 = ((b >>> 17) | (b << 15)) ^ ((b >>> 19) | (b << 13)) ^ (b >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
      }
      let [a, b, c, d, e, f, g, hh] = hash;
      for (let i = 0; i < 64; i += 1) {
        const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
        const ch = (e & f) ^ (~e & g);
        const t1 = (hh + S1 + ch + K[i] + w[i]) >>> 0;
        const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
        const maj = (a & b) ^ (a & c) ^ (b & c);
        const t2 = (S0 + maj) >>> 0;
        hh = g;
        g = f;
        f = e;
        e = (d + t1) >>> 0;
        d = c;
        c = b;
        b = a;
        a = (t1 + t2) >>> 0;
      }
      hash[0] = (hash[0] + a) >>> 0;
      hash[1] = (hash[1] + b) >>> 0;
      hash[2] = (hash[2] + c) >>> 0;
      hash[3] = (hash[3] + d) >>> 0;
      hash[4] = (hash[4] + e) >>> 0;
      hash[5] = (hash[5] + f) >>> 0;
      hash[6] = (hash[6] + g) >>> 0;
      hash[7] = (hash[7] + hh) >>> 0;
    }
    return hash.map((word) => word.toString(16).padStart(8, '0')).join('');
  }

  // The checksum rule of the server: SHA-256 of JSON.stringify(data) without the checksum field.
  function checksumHolds(data) {
    if (!data || typeof data.checksum !== 'string') return false;
    const copy = {};
    Object.keys(data).forEach((key) => {
      if (key !== 'checksum') copy[key] = data[key];
    });
    return sha256(JSON.stringify(copy)) === data.checksum;
  }

  // ---------------------------------------------------------------- the check list

  function record(result, code, path, message) {
    checks.push({ result, code, path, message });
  }

  /**
   * The `data-status` value of the hidden check list: fixed enum words and one date of the data, never a
   * text. The plan step reads it with the check-list command; it is an attribute, so the page never prints it. Decide
   * mode names no verdicts. Each value is kept only when it is one plain word (lower-case letters, `_` and the `-` of
   * `data-driven`) or, for `generated`, an ISO date-time; anything else is written `invalid`, so no data text can reach
   * the attribute the plan step reads.
   */
  const STATUS_WORD = /^[a-z_-]+$/;
  const STATUS_DATE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/;
  const statusWord = (value) => (typeof value === 'string' && STATUS_WORD.test(value) ? value : 'invalid');
  const statusDate = (value) => (value === 'none' || (typeof value === 'string' && STATUS_DATE.test(value)) ? value : 'invalid');

  function statusAttribute(mode, status, data) {
    if (mode !== 'analyze') return `page=${statusWord(status)} mode=decide`;
    const problem = data.problem || {};
    const curve = data.curves && data.curves.verdict;
    const market = data.market && data.market.verdict;
    const customer = data.customer && data.customer.verdict;
    return [
      `page=${statusWord(status)}`,
      `curve=${statusWord(curve && curve.value ? curve.value : 'none')}`,
      `market=${statusWord(market && market.value ? market.value : 'none')}`,
      `customer=${statusWord(customer && customer.value ? customer.value : 'none')}`,
      `kind=${statusWord(problem.backlog || 'none')}`,
      `stop=${statusWord(problem.stop && problem.stop.kind ? problem.stop.kind : 'none')}`,
      `generated=${statusDate(data.generated_at || 'none')}`,
    ].join(' ');
  }

  function writeChecks() {
    const pre = $('continuum-checks');
    pre.textContent = checks
      .map((check) => JSON.stringify({ path: check.path, code: check.code, result: check.result, message: check.message }))
      .join('\n');
    if (checksTableBody) {
      while (checksTableBody.firstChild) checksTableBody.removeChild(checksTableBody.firstChild);
      checks.forEach((check) => {
        const row = add(checksTableBody, h('tr', 'check-row'));
        add(row, h('td', `result-${check.result}`, STRINGS.result[check.result]));
        add(row, h('td', null, check.code));
        add(row, h('td', 'code-path', check.path || ''));
        add(row, h('td', null, check.message));
      });
    }
    if (checksSummaryNode) {
      const count = (result) => checks.filter((check) => check.result === result).length;
      checksSummaryNode.textContent = sub(STRINGS.checksSummary, {
        p: fmt(count('pass')), f: fmt(count('fail')), n: fmt(count('note')), s: fmt(count('skipped')),
      });
    }
  }

  // ---------------------------------------------------------------- the JSON Schema validator (V1)

  function schemaKeywordsSupported(node) {
    if (Array.isArray(node)) return node.every(schemaKeywordsSupported);
    if (!node || typeof node !== 'object') return true;
    return Object.keys(node).every((key) => {
      if (SCHEMA_KEYWORDS.indexOf(key) < 0) return false;
      if (key === 'properties' || key === '$defs') {
        return Object.keys(node[key]).every((name) => schemaKeywordsSupported(node[key][name]));
      }
      if (key === 'items' || key === 'anyOf' || key === 'additionalProperties') return schemaKeywordsSupported(node[key]);
      return true;
    });
  }

  function typeMatches(type, value) {
    if (type === 'null') return value === null;
    if (type === 'array') return Array.isArray(value);
    if (type === 'object') return value !== null && typeof value === 'object' && !Array.isArray(value);
    if (type === 'integer') return Number.isInteger(value);
    if (type === 'number') return typeof value === 'number' && Number.isFinite(value);
    return typeof value === type;
  }

  function validate(schema, root, value, path, errors) {
    if (errors.length >= 25) return;
    if (schema.$ref) {
      const name = String(schema.$ref).replace('#/$defs/', '');
      validate(root.$defs[name], root, value, path, errors);
      return;
    }
    if (schema.anyOf) {
      const ok = schema.anyOf.some((option) => {
        const inner = [];
        validate(option, root, value, path, inner);
        return inner.length === 0;
      });
      if (!ok) errors.push({ path, message: 'The value matches none of the allowed shapes.' });
      return;
    }
    if ('const' in schema && value !== schema.const) {
      errors.push({ path, message: 'The value is not the expected constant.' });
      return;
    }
    if (schema.enum && schema.enum.indexOf(value) < 0) {
      errors.push({ path, message: 'The value is not one of the allowed values.' });
      return;
    }
    if (schema.type && !typeMatches(schema.type, value)) {
      errors.push({ path, message: `The value is not of type ${schema.type}.` });
      return;
    }
    if (typeof value === 'string') {
      const length = Array.from(value).length;
      if (schema.minLength !== undefined && length < schema.minLength) errors.push({ path, message: 'The text is too short.' });
      if (schema.maxLength !== undefined && length > schema.maxLength) errors.push({ path, message: 'The text is too long.' });
      if (schema.pattern !== undefined && !new RegExp(schema.pattern, 'u').test(value)) {
        errors.push({ path, message: 'The text does not have the expected form.' });
      }
    }
    if (typeof value === 'number') {
      if (schema.minimum !== undefined && value < schema.minimum) errors.push({ path, message: 'The number is too small.' });
      if (schema.maximum !== undefined && value > schema.maximum) errors.push({ path, message: 'The number is too large.' });
    }
    if (Array.isArray(value)) {
      if (schema.minItems !== undefined && value.length < schema.minItems) errors.push({ path, message: 'The list has too few entries.' });
      if (schema.maxItems !== undefined && value.length > schema.maxItems) errors.push({ path, message: 'The list has too many entries.' });
      if (schema.items) value.forEach((entry, index) => validate(schema.items, root, entry, `${path}[${index}]`, errors));
    }
    if (typeMatches('object', value)) {
      (schema.required || []).forEach((key) => {
        if (!(key in value)) errors.push({ path: path ? `${path}.${key}` : key, message: 'A required field is missing.' });
      });
      const properties = schema.properties || {};
      Object.keys(value).forEach((key) => {
        const childPath = path ? `${path}.${key}` : key;
        if (properties[key]) validate(properties[key], root, value[key], childPath, errors);
        else if (schema.additionalProperties === false) errors.push({ path: childPath, message: 'The field is not allowed.' });
      });
    }
  }

  // ---------------------------------------------------------------- data files

  // Reads the collected data files: which mode, which candidates, and whether each file holds.
  function loadData() {
    const current = collected.reports.filter((entry) => /^report-data(-[ABC])?\.js$/.test(entry.file));
    const previous = collected.reports.filter((entry) => /^previous-data(-[ABC])?\.js$/.test(entry.file));
    if (current.length === 0) {
      record('fail', 'DATA_CHECKSUM', 'report-data.js', 'No report data file was loaded.');
      return { page: STRINGS.pageChecksum };
    }
    for (const entry of current) {
      const version = entry.data && entry.data.schema_version;
      if (SUPPORTED_DATA_VERSIONS.indexOf(version) < 0) {
        record('fail', 'DATA_VERSION', entry.file, 'The data version is not supported by this template.');
        return { page: STRINGS.pageVersion };
      }
    }
    record('pass', 'DATA_VERSION', '', 'Every data file has a supported version.');
    const single = current.find((entry) => entry.file === 'report-data.js');
    const mode = single ? single.data.mode : current[0].data.mode;
    const keys = (single || current[0]).data.candidate_keys || [];
    const letters = ['A', 'B', 'C'].slice(0, keys.length);
    const expected = mode === 'analyze' ? ['report-data.js'] : letters.map((letter) => `report-data-${letter}.js`);
    for (const name of expected) {
      const entry = current.find((candidate) => candidate.file === name);
      if (!entry) {
        record('fail', 'DATA_CHECKSUM', name, 'A data file the data calls for is missing.');
        return { page: STRINGS.pageChecksum };
      }
      if (!checksumHolds(entry.data)) {
        record('fail', 'DATA_CHECKSUM', name, 'The checksum of this data file does not hold.');
        return { page: STRINGS.pageChecksum };
      }
    }
    record('pass', 'DATA_CHECKSUM', '', 'Every data file is present and its checksum holds.');
    const candidates = expected.map((name, index) => ({
      letter: mode === 'analyze' ? 'A' : letters[index],
      file: name,
      data: current.find((entry) => entry.file === name).data,
    }));
    if (mode === 'analyze') {
      if (candidates[0].data.candidate !== 'A' || keys.length !== 1) {
        record('fail', 'DATA_SET', 'report-data.js', 'The analysis data does not name exactly one candidate A.');
        return { page: STRINGS.pageSet };
      }
    } else {
      const first = candidates[0].data;
      const typedCount = keys.filter((key) => String(key).indexOf('t:') === 0).length;
      const distinct = new Set(keys).size === keys.length;
      for (const candidate of candidates) {
        const data = candidate.data;
        const sameTexts = JSON.stringify(data.texts.decide || null) === JSON.stringify(first.texts.decide || null);
        const ok =
          data.mode === 'decide' &&
          data.project_id === first.project_id &&
          JSON.stringify(data.candidate_keys) === JSON.stringify(keys) &&
          data.candidate === candidate.letter &&
          sameTexts;
        if (!ok) {
          record('fail', 'DATA_SET', candidate.file, 'This candidate file does not belong to the same decision.');
          return { page: STRINGS.pageSet };
        }
      }
      if (keys.length < 2 || keys.length > 3 || !distinct || typedCount > 1) {
        record('fail', 'DATA_SET', '', 'The candidates are not two or three distinct problems with at most one typed.');
        return { page: STRINGS.pageSet };
      }
      record('pass', 'DATA_SET', '', 'The candidate files belong to one decision.');
    }
    return { mode, candidates, previous };
  }

  // ---------------------------------------------------------------- the evidence index

  // The figures this page computes from figures the data holds (the same names as the server's), so
  // the data shape stays the same: the whole-number change of each curve's added_recent against its added_previous (at
  // least 1 when they differ, only when added_previous is above 0), and twice the window length.
  function derivedFigures(figures, letter) {
    const value = (name) => (figures[`${letter}.${name}`] ? Number(figures[`${letter}.${name}`].value) : null);
    const put = (name, number) => {
      if (!figures[`${letter}.${name}`]) figures[`${letter}.${name}`] = { value: number, text: fmt(number) };
    };
    ['traction', 'existing_solutions'].forEach((key) => {
      const recent = value(`${key}.added_recent`);
      const previous = value(`${key}.added_previous`);
      if (recent === null || previous === null || !(previous > 0)) return;
      put(`${key}.change_percent`, recent === previous ? 0 : Math.max(1, Math.round((Math.abs(recent - previous) / previous) * 100)));
    });
    const weeks = value('window_weeks');
    if (weeks !== null) put('window_weeks_double', weeks * 2);
  }

  function buildIndex(candidates) {
    const index = {};
    const figures = {};
    candidates.forEach((candidate, position) => {
      const data = candidate.data;
      Object.keys(data.figures || {}).forEach((name) => {
        figures[name] = data.figures[name];
      });
      const letter = candidate.letter;
      derivedFigures(figures, letter);
      index[data.problem.id] = { kind: 'statement', letter, text: plain(data.problem.statement), title: plain(data.problem.title) };
      index[data.curves.traction.id] = { kind: 'curve', letter, curve: 'traction', data };
      index[data.curves.existing_solutions.id] = { kind: 'curve', letter, curve: 'existing', data };
      if (position === 0) {
        const product = data.product;
        index[product.vision.id] = { kind: 'vision', letter: null, label: STRINGS.vision, text: plain(product.vision.text) };
        index[product.north_star.id] = { kind: 'vision', letter: null, label: STRINGS.northStar, text: plain(product.north_star.text) };
        index[product.goals.id] = { kind: 'vision', letter: null, label: STRINGS.goals, text: goalTexts(data).join('. ') };
      }
      data.items.quotes.forEach((quote) => {
        index[quote.id] = {
          kind: 'quote', letter, text: plain(quote.quote), session: quote.session, author_type: quote.author_type, item: quote,
        };
      });
      data.items.market.forEach((item) => {
        index[item.id] = {
          kind: 'market', letter, item,
          pain: plain(item.pain_point),
          shipped: plain(item.basis === 'search' ? item.shipped_original : item.what_they_shipped),
          company_id: item.company_id || null,
        };
      });
    });
    return { index, figures };
  }

  function goalTexts(data) {
    const labels = {};
    ((data.texts.labels && data.texts.labels.goals) || []).forEach((entry) => {
      labels[entry.code] = entry.label;
    });
    return (data.product.goals.items || []).map((goal) => {
      const text = plain(goal);
      return labels[text] || text;
    });
  }

  // ---------------------------------------------------------------- the text checks

  // Every string of the agent's text, with its path and whether it is a claim.
  function textEntries(text, mode) {
    const entries = [];
    const claim = (path, value, scope) => {
      if (value) entries.push({ path, kind: 'claim', value, scope });
    };
    const str = (path, value, scope, rule) => {
      if (typeof value === 'string') entries.push({ path, kind: 'string', value, scope, rule });
    };
    if (mode === 'analyze') {
      claim('problem', text.problem, 'A');
      claim('current_state', text.current_state, 'A');
      claim('goal_link', text.goal_link, 'A');
      (text.market_patterns.patterns || []).forEach((pattern, i) => {
        str(`market_patterns.patterns[${i}].name`, pattern.name, 'A', 'name');
        claim(`market_patterns.patterns[${i}].what_it_does`, pattern.what_it_does, 'A');
        (pattern.gaps || []).forEach((gap, j) => str(`market_patterns.patterns[${i}].gaps[${j}]`, gap, 'A'));
      });
      str('market_patterns.white_space_reason', text.market_patterns.white_space_reason, 'A');
      text.options.forEach((option, i) => {
        str(`options[${i}].title`, option.title, 'A', 'title');
        str(`options[${i}].user_visible_change`, option.user_visible_change, 'A', 'change');
        claim(`options[${i}].why`, option.why, 'A');
      });
      text.not_now.forEach((value, i) => str(`not_now[${i}]`, value, 'A', 'not_now'));
      text.risks.forEach((risk, i) => claim(`risks[${i}]`, risk, 'A'));
      text.collect.forEach((value, i) => str(`collect[${i}]`, value, 'A'));
      text.answers.forEach((answer, i) => str(`answers[${i}].question`, answer.question, 'A'));
      str('summary.headline', text.summary.headline, 'A', 'headline');
      claim('summary.situation', text.summary.situation, 'A');
      claim('summary.recommendation', text.summary.recommendation, 'A');
      claim('summary.main_risk', text.summary.main_risk, 'A');
      str('summary.excluded', text.summary.excluded, 'A', 'excluded');
      str('summary.next_step', text.summary.next_step, 'A', 'next_step');
    } else {
      text.candidates.forEach((candidate, i) => {
        claim(`candidates[${i}].problem`, candidate.problem, candidate.id);
        candidate.for.forEach((value, j) => claim(`candidates[${i}].for[${j}]`, value, candidate.id));
        candidate.against.forEach((value, j) => claim(`candidates[${i}].against[${j}]`, value, candidate.id));
      });
      claim('why', text.why, '*');
      text.collect.forEach((value, i) => str(`collect[${i}]`, value, '*'));
      text.answers.forEach((answer, i) => str(`answers[${i}].question`, answer.question, '*'));
      str('summary.headline', text.summary.headline, '*', 'headline');
      str('summary.next_step', text.summary.next_step, '*', 'next_step');
    }
    return entries;
  }

  // Word caps (V6). The Part A caps are set so the summary fits in two pages with every text at its cap.
  const CAPS = {
    headline: 14, excluded: 15, next_step: 15, title: 10, name: 8, not_now: 15, change: 30,
    'summary.situation': 35, 'summary.recommendation': 30, 'summary.main_risk': 25, option_why: 25,
  };

  function claimCap(path) {
    if (/^options\[\d\]\.why$/.test(path)) return CAPS.option_why;
    return CAPS[path] || 40;
  }

  function hasNumber(value) {
    const cleaned = String(value).replace(/\{figure:[^}]*\}/g, ' ').replace(/`[^`]*`/g, ' ');
    if (/[0-9]/.test(cleaned)) return true;
    if (/%/.test(cleaned)) return true;
    const lower = ` ${cleaned.toLowerCase().replace(/[^a-z\- ]+/g, ' ')} `;
    return RULES.quantity.some((word) => lower.indexOf(` ${word} `) >= 0);
  }

  function isVague(value) {
    const lower = ` ${String(value).toLowerCase().replace(/[^a-z\- ]+/g, ' ')} `;
    return RULES.vague.some((word) => lower.indexOf(` ${word} `) >= 0);
  }

  function figureNames(value) {
    const names = [];
    String(value).replace(/\{figure:([^}]*)\}/g, (match, name) => {
      names.push(name);
      return match;
    });
    return names;
  }

  // Runs every text check. Returns the blocked paths (path -> check code) and the status.
  function runTextChecks(ctx) {
    const { text, mode, index, figures, candidates, notes } = ctx;
    const blocked = {};
    const block = (path, code, message) => {
      if (!blocked[path]) blocked[path] = code;
      record('fail', code, path, message);
    };
    const answerIds = new Set((text.answers || []).map((answer) => answer.id));
    const codeIds = new Set(notes ? notes.files.map((file) => file.id) : []);
    const letters = candidates.map((candidate) => candidate.letter);
    const dataOf = {};
    candidates.forEach((candidate) => {
      dataOf[candidate.letter] = candidate.data;
    });
    const entries = textEntries(text, mode);
    const counts = { cites: 0, anchors: 0, numbers: 0, figures: 0 };

    const known = (id) => Boolean(index[id]) || answerIds.has(id) || codeIds.has(id);

    entries.forEach((entry) => {
      const value = entry.kind === 'claim' ? entry.value.text : entry.value;
      // V14 numbers
      counts.numbers += 1;
      if (hasNumber(value)) block(entry.path, 'NUMBER_IN_TEXT', 'The text holds a number, a percentage or a quantity word.');
      // Figures
      figureNames(value).forEach((name) => {
        counts.figures += 1;
        const letter = name.split('.')[0];
        const allowed = entry.scope === '*' ? letters : [entry.scope];
        if (!figures[name]) block(entry.path, 'UNKNOWN_FIGURE', `The figure ${name} is not in the data.`);
        else if (allowed.indexOf(letter) < 0) block(entry.path, 'UNKNOWN_FIGURE', `The figure ${name} belongs to another candidate.`);
      });
      // V6 caps
      const cap = entry.kind === 'claim' ? claimCap(entry.path) : CAPS[entry.rule];
      if (cap && words(value) > cap) record('note', 'CAP_EXCEEDED', entry.path, `The text is longer than ${cap} words.`);
      // V8 vague and V9 pattern
      if ((entry.rule === 'title' || entry.rule === 'name' || entry.rule === 'change') && isVague(value)) {
        record('note', 'VAGUE', entry.path, 'The text holds a vague word.');
      }
      if (entry.rule === 'change' && !/^When\s.+,\s*they\s.+/.test(value)) {
        record('note', 'PATTERN', entry.path, 'The change does not read When someone does something, they see or get something.');
      }
      if (entry.kind !== 'claim') return;
      const claim = entry.value;
      // V4 uncited
      if (claim.cites.length === 0 && claim.assumption !== true) {
        block(entry.path, 'UNCITED_CLAIM', 'The claim cites nothing and is not marked as an assumption.');
      }
      claim.cites.forEach((cite, i) => {
        counts.cites += 1;
        const citePath = `${entry.path}.cites[${i}]`;
        // V2 unknown evidence
        if (!known(cite.id)) {
          block(entry.path, 'UNKNOWN_EVIDENCE', `${cite.id} is not in the data, the answers or the code notes.`);
          return;
        }
        // V18 scope (decide)
        if (mode === 'decide' && entry.scope !== '*') {
          const own = cite.id.indexOf(`${entry.scope}.`) === 0;
          const shared = /^E:V[1-3]$/.test(cite.id) || answerIds.has(cite.id) || codeIds.has(cite.id);
          if (!own && !shared) block(entry.path, 'OUT_OF_SCOPE_EVIDENCE', `${cite.id} belongs to another candidate.`);
        }
        // V12 anchors
        const target = index[cite.id];
        if (target && (target.kind === 'quote' || target.kind === 'market')) {
          counts.anchors += 1;
          if (!cite.anchor) {
            block(entry.path, 'ANCHOR_MISMATCH', `The anchor for ${cite.id} is missing.`);
            return;
          }
          const anchorWords = words(cite.anchor);
          if (anchorWords < 2 || anchorWords > 15) record('note', 'CAP_EXCEEDED', `${citePath}.anchor`, 'An anchor has 2 to 15 words.');
          const needle = norm(cite.anchor);
          let fields;
          if (target.kind === 'quote') fields = [target.text];
          else if (/^(problem|candidates\[\d\]\.problem)$/.test(entry.path)) fields = [target.pain];
          else if (/^(market_patterns\.patterns\[\d\]\.what_it_does|options\[\d\]\.why)$/.test(entry.path)) fields = [target.shipped];
          else fields = [target.pain, target.shipped];
          if (!fields.some((field) => norm(field).indexOf(needle) >= 0)) {
            block(entry.path, 'ANCHOR_MISMATCH', `The anchor is not in ${cite.id}.`);
          }
        }
      });
    });

    // read_from_text anchors (analyze)
    if (mode === 'analyze') {
      (text.read_from_text || []).forEach((entry, i) => {
        const target = index[entry.quote];
        if (!target || target.kind !== 'quote' || norm(target.text).indexOf(norm(entry.anchor)) < 0) {
          block(`read_from_text[${i}]`, 'ANCHOR_MISMATCH', `The anchor is not in ${entry.quote}.`);
        }
      });
      (text.core_evidence || []).forEach((id, i) => {
        if (!known(id)) block(`core_evidence[${i}]`, 'UNKNOWN_EVIDENCE', `${id} is not in the data.`);
      });
    }

    record('pass', 'UNKNOWN_EVIDENCE', '', `${fmt(counts.cites)} citations were looked up in the data.`);
    record('pass', 'ANCHOR_MISMATCH', '', `${fmt(counts.anchors)} anchors were compared with the cited texts.`);
    record('pass', 'NUMBER_IN_TEXT', '', `${fmt(counts.numbers)} texts were checked for typed numbers.`);
    record('pass', 'UNKNOWN_FIGURE', '', `${fmt(counts.figures)} figure names were looked up in the data.`);

    const cites = (claim) => (claim ? claim.cites.map((cite) => cite.id) : []);
    const isAnswer = (id) => /^E:U[1-9][0-9]?$/.test(id);
    const isProduct = (id) => /^E:V[1-3]$/.test(id);
    const isCode = (id) => /^C[0-9]+$/.test(id);
    const sessionsCited = (claim, letter) => {
      const sessions = new Set();
      cites(claim).forEach((id) => {
        const target = index[id];
        if (target && target.kind === 'quote' && target.letter === letter && target.author_type !== 'internal') {
          sessions.add(target.session);
        }
      });
      return sessions.size;
    };

    let status = null;
    if (mode === 'analyze') {
      const data = dataOf.A;
      const r = text.recommended;
      const rec = text.options[r];
      const recPath = `options[${r}].why`;
      if (!rec) block('recommended', 'UNKNOWN_EVIDENCE', 'The recommended option does not exist.');
      // V5 assumptions
      const counted = [text.problem].concat(text.options.map((option) => option.why));
      if (text.current_state && notes) counted.push(text.current_state);
      if (plain(data.product.vision.text) || plain(data.product.north_star.text)) counted.push(text.goal_link);
      const assumed = counted.filter((claim) => claim && claim.assumption === true).length;
      if (assumed / counted.length > RULE_VALUES.assumptionShare) {
        status = 'insufficient';
        record('fail', 'TOO_MANY_ASSUMPTIONS', '', `More than ${assumptionPercent()} percent of the counted claims are assumptions.`);
      } else {
        record('pass', 'TOO_MANY_ASSUMPTIONS', '', 'Assumptions are within the limit.');
      }
      if (rec) {
        // V15
        const needed = data.required_sessions || 0;
        if (sessionsCited(rec.why, 'A') < needed) block(recPath, 'WEAK_RECOMMENDATION', 'The reason cites too few customer sessions.');
        else record('pass', 'WEAK_RECOMMENDATION', recPath, 'The reason cites enough customer sessions.');
        // V19
        const patterns = text.market_patterns.patterns || [];
        const servedCompanies = new Set(
          data.items.market.filter((item) => item.basis === 'fit_checked').slice(0, MARKET_SERVED_MAX)
            .map((item) => item.company_id).filter(Boolean)
        );
        const minCompanies = Math.min(2, servedCompanies.size);
        patterns.forEach((pattern, i) => {
          const companies = new Set(
            cites(pattern.what_it_does).map((id) => index[id]).filter((t) => t && t.kind === 'market' && t.company_id).map((t) => t.company_id)
          );
          if (companies.size < minCompanies) {
            block(`market_patterns.patterns[${i}].what_it_does`, 'MARKET_IGNORED', 'The pattern cites too few distinct companies.');
          }
        });
        const marketValue = data.market.verdict ? data.market.verdict.value : null;
        if (marketValue === 'strong' || marketValue === 'moderate') {
          const pattern = patterns.find((p) => p.id === rec.pattern_id);
          const patternItems = pattern ? cites(pattern.what_it_does).filter((id) => /E:M/.test(id)) : [];
          const followed = pattern && cites(rec.why).some((id) => patternItems.indexOf(id) >= 0);
          if (!followed) block(recPath, 'MARKET_IGNORED', 'The recommended option does not follow a pattern and cite its existing solutions.');
          else record('pass', 'MARKET_IGNORED', recPath, 'The recommended option follows a market pattern.');
        }
        // V20
        text.options.forEach((option, i) => {
          if (option.pattern_id === 'novel' && !cites(option.why).some((id) => /E:Q/.test(id) || isAnswer(id))) {
            block(`options[${i}].why`, 'UNBACKED_NOVEL', 'A new approach cites no quote and no answer.');
          }
        });
        // V21
        const recCites = cites(rec.why);
        const specific = notes ? recCites.some(isCode) : recCites.some((id) => isProduct(id) || isAnswer(id));
        if (!specific) block(recPath, 'NOT_PRODUCT_SPECIFIC', 'The reason is not tied to the code, the product or an answer.');
        else record('pass', 'NOT_PRODUCT_SPECIFIC', recPath, 'The reason is tied to this product.');
        // V24
        if (data.curves.verdict.value !== 'not_available') {
          const curveIds = [data.curves.traction.id, data.curves.existing_solutions.id];
          ['summary.situation', recPath].forEach((path) => {
            const claim = path === 'summary.situation' ? text.summary.situation : rec.why;
            if (!cites(claim).some((id) => curveIds.indexOf(id) >= 0)) block(path, 'CURVES_NOT_CITED', 'The text does not cite a curve.');
          });
        }
        // Hypothesis shape
        if (data.status === 'hypothesis' && (text.options.length !== 1 || text.collect.length < 1)) {
          block('options', 'HYPOTHESIS_SHAPE', 'A hypothesis needs exactly one option and one to three questions to collect.');
        }
      }
    } else {
      // V5 for decide
      const counted = [];
      text.candidates.forEach((candidate) => {
        counted.push(candidate.problem);
        candidate.for.forEach((claim) => counted.push(claim));
        candidate.against.forEach((claim) => counted.push(claim));
      });
      counted.push(text.why);
      const assumed = counted.filter((claim) => claim.assumption === true).length;
      if (assumed / counted.length > RULE_VALUES.assumptionShare) {
        status = 'insufficient';
        record('fail', 'TOO_MANY_ASSUMPTIONS', '', `More than ${assumptionPercent()} percent of the counted claims are assumptions.`);
      } else {
        record('pass', 'TOO_MANY_ASSUMPTIONS', '', 'Assumptions are within the limit.');
      }
      const whyCites = cites(text.why);
      const verdictOf = (letter) => dataOf[letter] && dataOf[letter].curves.verdict;
      // V15
      if (text.now && dataOf[text.now]) {
        if (sessionsCited(text.why, text.now) < (dataOf[text.now].required_sessions || 0)) {
          block('why', 'WEAK_RECOMMENDATION', 'The decision cites too few customer sessions of the chosen candidate.');
        } else {
          record('pass', 'WEAK_RECOMMENDATION', 'why', 'The decision cites enough customer sessions of the chosen candidate.');
        }
      } else {
        record('skipped', 'WEAK_RECOMMENDATION', 'why', 'No candidate is chosen for now, so the session check did not run.');
      }
      // V21
      const specific = notes ? whyCites.some(isCode) : whyCites.some((id) => isProduct(id) || isAnswer(id));
      if (!specific) block('why', 'NOT_PRODUCT_SPECIFIC', 'The decision is not tied to the code, the product or an answer.');
      else record('pass', 'NOT_PRODUCT_SPECIFIC', 'why', 'The decision is tied to this product.');
      // V22
      const chosen = text.now || text.order[0];
      if (dataOf[chosen]) {
        const weaker = letters.some((other) => {
          if (other === chosen) return false;
          const a = dataOf[chosen];
          const b = dataOf[other];
          return b.curves.verdict.rank > a.curves.verdict.rank && b.curves.traction.added_recent > a.curves.traction.added_recent;
        });
        if (weaker && !whyCites.some((id) => isAnswer(id) || isProduct(id))) {
          block('why', 'DOMINATED_CHOICE', 'The chosen candidate is weaker on both curves and the reason gives no answer or goal.');
        } else {
          record('pass', 'DOMINATED_CHOICE', 'why', 'The chosen candidate is not weaker on both curves, or the reason gives an answer or goal.');
        }
      }
      // V23
      if (text.now) {
        const allWeak = letters.every((letter) => ['weak', 'not_available'].indexOf(verdictOf(letter).value) >= 0);
        if (allWeak || (verdictOf(text.now) && verdictOf(text.now).value === 'not_available')) {
          block('why', 'NOW_NOT_ALLOWED', 'Building now is not allowed by the curves.');
        }
      } else if (text.collect.length < 1) {
        block('why', 'NOW_NOT_ALLOWED', 'Without a candidate to build now, the text needs questions to collect.');
      }
      // V24
      text.order.forEach((letter) => {
        const curveIds = [`${letter}.E:T1`, `${letter}.E:X1`];
        if (!whyCites.some((id) => curveIds.indexOf(id) >= 0)) {
          block('why', 'CURVES_NOT_CITED', `The decision does not cite a curve of candidate ${letter}.`);
        }
      });
    }
    return { blocked, status };
  }

  // ---------------------------------------------------------------- rendering helpers bound to one report

  function makeRenderer(ctx) {
    const { index, figures, blocked } = ctx;
    const cited = new Set();

    function fill(value) {
      return String(value).replace(/\{figure:([^}]*)\}/g, (match, name) => (figures[name] ? figures[name].text : match));
    }

    // The same text written into a node, each filled figure in its own span.count, so the numbers stand out.
    function fillCounts(node, value) {
      String(value).split(/(\{figure:[^}]*\})/).forEach((part, i) => {
        if (!part) return;
        const name = i % 2 ? /^\{figure:([^}]*)\}$/.exec(part)[1] : null;
        if (name && figures[name]) add(node, h('span', 'count', figures[name].text));
        else txt(node, part);
      });
      return node;
    }

    // The reader sees what happened in words only; the check code stays in the check list.
    function warningBox(code) {
      return h('div', 'warning-box', STRINGS.box[code] || STRINGS.box.UNKNOWN_EVIDENCE);
    }

    function appendCites(node, claim) {
      claim.cites.forEach((cite) => {
        cited.add(cite.id);
        if (index[cite.id] || /^E:U|^C[0-9]/.test(cite.id)) {
          const link = h('a', 'cite', cite.id);
          link.setAttribute('href', `#idx-${cite.id}`);
          add(node, link);
        } else {
          add(node, h('span', 'cite-plain', cite.id));
        }
      });
      if (claim.assumption) add(node, h('span', 'assumption', STRINGS.assumption));
    }

    function claimNode(claim, path, tag, cls) {
      if (!claim) return null;
      if (blocked[path]) return warningBox(blocked[path]);
      const node = h(tag || 'p', cls || null);
      txt(node, fill(claim.text));
      appendCites(node, claim);
      return node;
    }

    function stringNode(value, path, tag, cls) {
      if (blocked[path]) return warningBox(blocked[path]);
      return h(tag || 'p', cls || null, fill(value));
    }

    // A block: its heading (h2 unless given) with its labels, and its text.
    function block(label, child, cls, headingTag, sources) {
      const node = h('div', cls ? `block ${cls}` : 'block');
      add(node, tagged(h(headingTag || 'h2', null, label), sources));
      if (child) add(node, child);
      return node;
    }

    return { fill, fillCounts, warningBox, claimNode, stringNode, block, cited, appendCites };
  }

  // ---------------------------------------------------------------- charts

  const DAY_MS = 86400000;

  function weekDate(first, offset) {
    const start = Date.parse(`${first}T00:00:00Z`);
    return new Date(start + offset * 7 * DAY_MS);
  }

  function weekKey(date) {
    return date.toISOString().slice(0, 10);
  }

  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  // One viewBox unit per CSS pixel, so the chart text prints at the small text size of report.css.
  const PX_PER_MM = 96 / 25.4;
  // The chart widths in mm (the charts sit on the page with no panel): the 166 mm text column, and for the
  // decision's two charts side by side, half the column less the 3.4 mm gap.
  const CHART_FULL_MM = 166;
  const CHART_HALF_MM = 81.3;
  // The chart heights in mm, the same as .chart-a, .chart-b, .chart-small, .chart-half and .chart-weekly in report.css.
  const CHART_HEIGHT_MM = { a: 48, b: 66, small: 46, half: 48, weekly: 40 };

  // The top of an axis and its step: whole numbers, or for averages (`fractional`) steps such as 0.1, 0.2 or 0.5, so
  // a small curve still fills its chart.
  function niceTop(max, fractional) {
    if (max <= 0) return { top: 1, step: 1 };
    const raw = max / 4;
    const power = Math.pow(10, Math.floor(Math.log10(raw)));
    let step = [1, 2, 5, 10].map((m) => m * power).find((candidate) => candidate >= raw) || 10 * power;
    step = fractional ? Number(step.toPrecision(6)) : Math.max(1, Math.round(step));
    return { top: Math.ceil(max / step - 1e-9) * step, step };
  }

  // An axis with a given number of steps, the smallest nice step that reaches `max`. Two axes with the same number of
  // steps share one grid, as the app's chart does.
  function scaleWithSteps(max, steps, fractional) {
    const raw = max / steps;
    if (raw <= 0) return { top: steps, step: 1 };
    const power = Math.pow(10, Math.floor(Math.log10(raw)));
    let step = [1, 2, 5, 10].map((m) => m * power).find((candidate) => candidate >= raw * (1 - 1e-9)) || 10 * power;
    step = fractional ? Number(step.toPrecision(6)) : Math.max(1, Math.ceil(step));
    return { top: step * steps, step };
  }

  // The tick values of an axis, from 0 to its top.
  function tickValues(scale) {
    const values = [];
    for (let k = 0; k * scale.step <= scale.top * (1 + 1e-9); k += 1) values.push(Number((k * scale.step).toFixed(6)));
    return values;
  }

  // Month labels on month starts under the plot, every 1, 2, 3, 6 or 12 months on calendar-aligned months, as many as
  // fit; a label too close to the one before it is left out.
  function monthLabels(node, firstKey, weekCount, x, plotW, height) {
    const monthWeeks = [];
    for (let i = 0; i < weekCount; i += 1) {
      const date = weekDate(firstKey, i);
      const prev = weekDate(firstKey, i - 1);
      if (i === 0 || date.getUTCMonth() !== prev.getUTCMonth()) monthWeeks.push({ i, date });
    }
    const maxLabels = Math.max(2, Math.floor(plotW / 80));
    const stepMonths = [1, 2, 3, 6, 12].find((step) => monthWeeks.length / step <= maxLabels) || 12;
    let lastX = -Infinity;
    monthWeeks.forEach((entry) => {
      // A month label is about 70 units wide and centred, so two labels need at least 90 between their centres
      // (a partial first month next to the next month printed as "Jun 2026Jul 2026").
      if (entry.date.getUTCMonth() % stepMonths !== 0 || x(entry.i) - lastX < 90) return;
      lastX = x(entry.i);
      const t = svg('text', { class: 'axis-text', x: x(entry.i), y: height - 9, 'text-anchor': 'middle' });
      t.textContent = `${MONTHS[entry.date.getUTCMonth()]} ${entry.date.getUTCFullYear()}`;
      node.appendChild(t);
    });
  }

  // The weeks of a candidate's two windows, for an empty chart: from 2W weeks before the window end up to it.
  function windowRange(data) {
    const weeks = data.curves.window_weeks * 2;
    return { first: weekKey(weekDate(data.curves.window_end, -(weeks - 1))), weeks };
  }

  // An empty chart (the chart with a no-data overlay instead of the band): the same frame, the dashed grid,
  // the zero of the axis and the months of the report's two windows, with the data's "No data" label over its middle.
  // The reason is the line under it (chartWithLegend).
  function emptyChart(options, width, height) {
    const node = svg('svg', {
      class: `chart ${options.cls} chart-no-data`, viewBox: `0 0 ${width} ${height}`, role: 'img', 'aria-label': options.title,
    });
    const pad = { left: 40, right: 14, top: 12, bottom: 30 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;
    const steps = 4;
    for (let k = 0; k <= steps; k += 1) {
      const gy = pad.top + plotH - (k * plotH) / steps;
      node.appendChild(svg('line', { class: 'grid', x1: pad.left, x2: width - pad.right, y1: gy, y2: gy }));
    }
    const zero = svg('text', { class: 'axis-text', x: pad.left - 6, y: pad.top + plotH + 4.5, 'text-anchor': 'end' });
    zero.textContent = fmt(0);
    node.appendChild(zero);
    if (options.range) {
      const count = options.range.weeks;
      monthLabels(node, options.range.first, count, (i) => pad.left + (count <= 1 ? plotW / 2 : (i * plotW) / (count - 1)), plotW, height);
    }
    const label = svg('text', { class: 'no-data-text', x: pad.left + plotW / 2, y: pad.top + plotH / 2 + 4.5, 'text-anchor': 'middle' });
    label.textContent = options.overlay;
    node.appendChild(label);
    return node;
  }

  // The app's chart: on white with no panel, a light dashed horizontal grid, the left and right axes labelled,
  // month labels under the plot. series: [{ cls, dash, first, points, axis }], a null point leaves a gap in its line;
  // stop markers: [{ week, kind, label }]. `axisTitle` names the unit over each axis (the weekly activity).
  function drawChart(options) {
    const width = Math.round(options.widthMm * PX_PER_MM);
    const height = Math.round(options.heightMm * PX_PER_MM);
    const series = options.series;
    const keys = [];
    series.forEach((entry) => {
      entry.points.forEach((value, i) => keys.push(weekKey(weekDate(entry.first, i))));
    });
    if (keys.length === 0 || options.empty) return emptyChart(options, width, height);
    const node = svg('svg', {
      class: `chart ${options.cls}`, viewBox: `0 0 ${width} ${height}`, role: 'img', 'aria-label': options.title,
    });
    keys.sort();
    const firstKey = keys[0];
    const lastKey = keys[keys.length - 1];
    const weekCount = Math.round((Date.parse(lastKey) - Date.parse(firstKey)) / (7 * DAY_MS)) + 1;
    const hasLeft = series.some((entry) => entry.axis === 'left');
    const hasRight = series.some((entry) => entry.axis === 'right');
    const pad = { left: hasLeft ? 40 : 14, right: hasRight ? 40 : 14, top: options.stops.length || options.axisTitle ? 26 : 12, bottom: 30 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;
    const x = (i) => pad.left + (weekCount <= 1 ? plotW / 2 : (i * plotW) / (weekCount - 1));
    const scales = {};
    const maxima = {};
    ['left', 'right'].forEach((axis) => {
      const values = [];
      series.filter((e) => e.axis === axis).forEach((e) => e.points.forEach((value) => values.push(value === null ? 0 : value)));
      maxima[axis] = Math.max(0, ...values);
      scales[axis] = niceTop(maxima[axis], options.fractional);
    });
    if (hasLeft && hasRight) {
      // Both axes take the larger number of steps, so their ticks sit on the same grid lines.
      const steps = Math.max(...['left', 'right'].map((axis) => Math.round(scales[axis].top / scales[axis].step)));
      ['left', 'right'].forEach((axis) => {
        scales[axis] = scaleWithSteps(maxima[axis], steps, options.fractional);
      });
    }
    const y = (axis, value) => pad.top + plotH - (value / scales[axis].top) * plotH;
    // grid and ticks
    const tickAxis = hasLeft ? 'left' : 'right';
    tickValues(scales[tickAxis]).forEach((v) => {
      const gy = y(tickAxis, v);
      node.appendChild(svg('line', { class: 'grid', x1: pad.left, x2: width - pad.right, y1: gy, y2: gy }));
    });
    ['left', 'right'].forEach((axis) => {
      if ((axis === 'left' && !hasLeft) || (axis === 'right' && !hasRight)) return;
      const lineCls = series.find((e) => e.axis === axis).cls;
      tickValues(scales[axis]).forEach((v) => {
        const t = svg('text', {
          class: `axis-text ${lineCls}`,
          x: axis === 'left' ? pad.left - 6 : width - pad.right + 6,
          y: y(axis, v) + 4.5,
          'text-anchor': axis === 'left' ? 'end' : 'start',
        });
        t.textContent = fmt(v);
        node.appendChild(t);
      });
    });
    // The unit over each axis: at the outer edge, above the top tick.
    if (options.axisTitle) {
      [['left', hasLeft, 0, 'start'], ['right', hasRight, width, 'end']].forEach(([, shown, at, anchor]) => {
        if (!shown) return;
        const t = svg('text', { class: 'axis-text axis-title', x: at, y: pad.top - 12, 'text-anchor': anchor });
        t.textContent = options.axisTitle;
        node.appendChild(t);
      });
    }
    monthLabels(node, firstKey, weekCount, x, plotW, height);
    // lines
    series.forEach((entry) => {
      const offset = Math.round((Date.parse(entry.first) - Date.parse(firstKey)) / (7 * DAY_MS));
      let d = '';
      let open = false;
      entry.points.forEach((value, i) => {
        if (value === null) {
          open = false;
          return;
        }
        d += `${open ? 'L' : 'M'}${x(offset + i).toFixed(1)} ${y(entry.axis, value).toFixed(1)} `;
        open = true;
      });
      node.appendChild(svg('path', { class: `line ${entry.cls}${entry.dash ? ` ${entry.dash}` : ''}`, d: d.trim() }));
    });
    // stop markers
    options.stops.forEach((stop) => {
      const i = Math.round((Date.parse(stop.week) - Date.parse(firstKey)) / (7 * DAY_MS));
      if (i < 0 || i >= weekCount) return;
      node.appendChild(svg('line', { class: `stop-line ${stop.kind}`, x1: x(i), x2: x(i), y1: pad.top, y2: pad.top + plotH }));
      const toLeft = i > weekCount / 2;
      const t = svg('text', { class: 'stop-text', x: x(i) + (toLeft ? -4 : 4), y: pad.top - 9, 'text-anchor': toLeft ? 'end' : 'start' });
      t.textContent = stop.label;
      node.appendChild(t);
    });
    return node;
  }

  // A legend entry (the app's legend under the chart): a round dot in the line's colour, then the curve's name. A
  // decision's entry shows a short piece of the line instead, so its dash tells the candidates apart in a black-and-white
  // print.
  function legendItem(label, lineCls, withDash) {
    const item = h('span', 'legend-item');
    add(item, h('span', `${withDash ? 'legend-line' : 'legend-dot'} ${lineCls}`));
    txt(item, label);
    return item;
  }

  // The chart and its legend under it, in the figure; an empty chart has its reason under it instead.
  function chartWithLegend(panel, chart, legend, reason) {
    add(panel, chart);
    const drawn = !chart.classList.contains('chart-no-data');
    if (drawn && legend) add(panel, legend);
    if (!drawn) add(panel, h('p', 'chart-reason', reason || STRINGS.emptyChart.generic));
    return drawn;
  }

  function stopsOf(data) {
    const stop = data.chart.stop;
    if (!stop) return [];
    const labels = data.texts.labels;
    return [{ week: stop.week, kind: stop.kind, label: stop.kind === 'shipped' ? labels.stop_shipped : labels.stop_archived }];
  }

  // A figure: a heading with its labels, the chart with its legend under it, and a plain caption under the figure.
  // `intro` holds the paragraphs between the heading and the chart.
  function figure(headingTag, title, intro, sources) {
    const wrap = h('div', 'chart-block');
    if (headingTag) add(wrap, tagged(h(headingTag, null, title), sources));
    (intro || []).forEach((node) => add(wrap, node));
    const panel = add(wrap, h('div', 'figure'));
    return { wrap, panel };
  }

  // The combined chart of one candidate: existing solutions on the left axis, traction on the right. The legend names
  // the curves only; on the summary (size a) the caption says what each drawn line did in the window, each on its
  // own line, then the caption of the chart. In the dossier it sits under the heading The curves.
  function combinedChart(data, fill, size, intro) {
    const labels = data.texts.labels;
    const summary = size === 'a';
    const { wrap, panel } = figure(summary ? 'h2' : null, labels.chart_title, intro, curveSources(data, 'both'));
    const legend = h('div', 'legend');
    const typed = data.problem.kind === 'typed';
    const existingEmpty = data.curves.existing_solutions.status !== 'ready';
    add(legend, legendItem(labels.existing_axis, 'existing'));
    add(legend, legendItem(typed ? labels.no_traction_data : labels.traction_axis, 'traction'));
    const series = [];
    if (!existingEmpty) series.push({ cls: 'existing', first: data.chart.first_week, points: data.chart.existing_solutions.points, axis: 'left' });
    if (!typed) series.push({ cls: 'traction', first: data.chart.first_week, points: data.chart.traction.points, axis: 'right' });
    const drawn = chartWithLegend(panel, drawChart({
      cls: summary ? 'chart-a' : 'chart-b', widthMm: CHART_FULL_MM, heightMm: CHART_HEIGHT_MM[summary ? 'a' : 'b'], title: labels.chart_title,
      series, stops: stopsOf(data), empty: series.length === 0, overlay: labels.no_data, range: windowRange(data),
    }), legend, typed ? STRINGS.emptyChart.typed : STRINGS.emptyChart.generic);
    const parts = [];
    if (summary && drawn) {
      if (!existingEmpty) parts.push(`${labels.existing_chart_title}. ${fill(data.texts.existing_solutions_direction)}`);
      if (!typed) parts.push(`${labels.traction_chart_title}. ${fill(data.texts.traction_direction)}`);
    }
    // The chart's own caption. A typed problem's source is in the heading's One-off box; on the summary it says on
    // the same line that the app has no saved research for it (a note block of its own pushed page 1 over).
    const last = [];
    if (!typed) last.push(labels.traction_caption);
    if (typed && summary && data.texts.no_saved_research) last.push(data.texts.no_saved_research);
    if (data.chart.capped) last.push(labels.capped_note);
    if (data.texts.jump_note) last.push(fill(data.texts.jump_note));
    if (last.length) parts.push(last.join(' '));
    if (parts.length) add(wrap, lines(h('p', 'caption'), parts));
    return wrap;
  }

  // One curve of one candidate, in the dossier: its sentence, its chart and its caption.
  function singleChart(data, which, fill) {
    const labels = data.texts.labels;
    const isExisting = which === 'existing';
    const typed = data.problem.kind === 'typed';
    const title = isExisting ? labels.existing_chart_title : labels.traction_chart_title;
    if (!isExisting && typed) {
      // A typed problem has no traction: one line instead of an empty chart.
      const wrap = h('div', 'chart-block');
      add(wrap, h('h3', null, title));
      add(wrap, h('p', null, data.texts.traction_series));
      return wrap;
    }
    const line = h('p', 'series-lines', fill(isExisting ? data.texts.existing_series : data.texts.traction_series));
    const { wrap, panel } = figure('h3', title, [line], curveSources(data, which));
    const empty = isExisting ? data.curves.existing_solutions.status !== 'ready' : false;
    const points = isExisting ? data.chart.existing_solutions.points : data.chart.traction.points;
    chartWithLegend(panel, drawChart({
      cls: 'chart-small', widthMm: CHART_FULL_MM, heightMm: CHART_HEIGHT_MM.small, title,
      series: empty ? [] : [{ cls: isExisting ? 'existing' : 'traction', first: data.chart.first_week, points, axis: 'left' }],
      stops: stopsOf(data), empty, overlay: labels.no_data, range: windowRange(data),
    }), null, typed ? STRINGS.emptyChart.typed : isExisting ? STRINGS.emptyChart.existing : STRINGS.emptyChart.traction);
    if (!isExisting) add(wrap, h('p', 'caption', labels.traction_caption));
    return wrap;
  }

  // A candidate's colour class and dash: A solid, B dashed, C dotted.
  function candidateStyle(letter) {
    return { colour: `cand-${letter.toLowerCase()}`, dash: letter === 'B' ? 'dash-b' : letter === 'C' ? 'dash-c' : '' };
  }

  // Decide: one chart per curve with a line per candidate, every line on one scale. Each candidate keeps one colour in
  // both charts, the legend and the tables; the dashes stay as a second cue for a black-and-white print. `values`
  // turns a candidate's cumulative points into the points drawn (the weekly activity draws their trend).
  function decideFigure(candidates, which, options) {
    const isExisting = which === 'existing';
    const has = (data) => hasCurve(data, isExisting ? 'existing' : 'traction');
    const { wrap, panel } = figure('h3', options.title, null, decideSources(candidates, has));
    const legend = h('div', 'legend');
    const series = [];
    const stops = [];
    candidates.forEach((candidate) => {
      const data = candidate.data;
      const { colour, dash } = candidateStyle(candidate.letter);
      const typed = data.problem.kind === 'typed';
      const points = isExisting ? data.chart.existing_solutions.points : data.chart.traction.points;
      const empty = isExisting ? data.curves.existing_solutions.status !== 'ready' || points.length === 0 : typed || points.length === 0;
      let label = candidate.letter;
      if (typed) label = `${candidate.letter} ${isExisting ? data.texts.labels.live_short : data.texts.labels.no_traction_data}`;
      add(legend, legendItem(label, `${which} ${colour}${dash ? ` ${dash}` : ''}`, true));
      if (!empty) {
        series.push({
          cls: `${which} ${colour}`, dash, first: data.chart.first_week,
          points: options.values ? options.values(points, data) : points, axis: 'left',
        });
      }
      if (options.stops) stopsOf(data).forEach((stop) => stops.push({ week: stop.week, kind: stop.kind, label: `${candidate.letter} ${stop.label}` }));
    });
    const first = candidates[0].data;
    const drawn = chartWithLegend(panel, drawChart({
      cls: options.cls, widthMm: CHART_HALF_MM, heightMm: CHART_HEIGHT_MM[options.height], fractional: options.fractional,
      title: options.title, series, stops, empty: series.length === 0, axisTitle: options.axisTitle,
      overlay: first.texts.labels.no_data, range: windowRange(first),
    }), legend, STRINGS.emptyChart.decide);
    return { wrap, drawn };
  }

  function decideChart(candidates, which) {
    const first = candidates[0].data.texts.labels;
    const title = which === 'existing' ? first.existing_chart_title : first.traction_chart_title;
    return decideFigure(candidates, which, { title, cls: 'chart-half', height: 'half', stops: true }).wrap;
  }

  // ---------------------------------------------------------------- Weekly activity

  // The weekly counts of a cumulative series: the difference of each point and the one before it. The first week has no
  // point before it: it is its own point when the chart starts at zero, and not known (null) when older weeks were cut.
  function weeklyCounts(points, capped) {
    return points.map((value, i) => (i === 0 ? (capped ? null : value) : value - points[i - 1]));
  }

  // The trend line: the rolling average of the weekly counts over the last `weeks` weeks, (points[i] - points[i - weeks])
  // divided by `weeks`. Before the first week everything is zero, unless older weeks were cut: then the first `weeks`
  // weeks have no average (null).
  function rollingAverage(points, capped, weeks) {
    return points.map((value, i) => {
      if (i < weeks && capped) return null;
      return (value - (i < weeks ? 0 : points[i - weeks])) / weeks;
    });
  }

  // The sum of the weekly counts, for the legend.
  function weeklyTotal(points, capped) {
    return weeklyCounts(points, capped).reduce((sum, value) => sum + (value || 0), 0);
  }

  function weeklyCaption(candidates) {
    const first = candidates[0].data;
    const caption = h('p', 'caption', sub(STRINGS.weekly.caption, { weeks: fmt(first.curves.window_weeks) }));
    if (candidates.some((candidate) => candidate.data.chart.capped)) txt(caption, ` ${first.texts.labels.capped_note}`);
    return caption;
  }

  // An analysis: one chart of the 12-week trend curves only, the existing solutions on the left axis and, unless
  // the problem is typed, the ideas on the right axis, like the summary chart.
  function analysisWeekly(data) {
    const typed = data.problem.kind === 'typed';
    const capped = data.chart.capped;
    const weeks = data.curves.window_weeks;
    const { wrap, panel } = figure('h2', STRINGS.weekly.title, null, curveSources(data, 'both'));
    wrap.className = 'chart-block weekly-block';
    const legend = h('div', 'legend');
    const existing = data.chart.existing_solutions.points;
    const ideas = data.chart.traction.points;
    const existingEmpty = data.curves.existing_solutions.status !== 'ready' || existing.length === 0;
    const series = [];
    if (!existingEmpty) series.push({ cls: 'existing', first: data.chart.first_week, points: rollingAverage(existing, capped, weeks), axis: 'left' });
    add(legend, legendItem(existingEmpty ? STRINGS.weekly.existingTitle : sub(STRINGS.weekly.existing, { n: fmt(weeklyTotal(existing, capped)) }), 'existing'));
    if (!typed) {
      if (ideas.length) series.push({ cls: 'traction', first: data.chart.first_week, points: rollingAverage(ideas, capped, weeks), axis: 'right' });
      add(legend, legendItem(ideas.length === 0 ? STRINGS.weekly.ideasTitle : sub(STRINGS.weekly.ideas, { n: fmt(weeklyTotal(ideas, capped)) }), 'traction'));
    }
    const drawn = chartWithLegend(panel, drawChart({
      cls: 'chart-weekly', widthMm: CHART_FULL_MM, heightMm: CHART_HEIGHT_MM.weekly, title: STRINGS.weekly.title, series,
      stops: [], fractional: true, empty: series.length === 0, axisTitle: STRINGS.weekly.axis,
      overlay: data.texts.labels.no_data, range: windowRange(data),
    }), legend, typed ? STRINGS.emptyChart.typed : STRINGS.emptyChart.generic);
    if (drawn) add(wrap, weeklyCaption([{ data }]));
    return wrap;
  }

  // A decision: one chart per curve side by side, a trend line per candidate in its colour, every line on one scale.
  function decideWeekly(candidates) {
    const block = h('div', 'weekly-block');
    add(block, h('h2', null, STRINGS.weekly.title));
    const pair = add(block, h('div', 'charts-two'));
    let drawn = false;
    ['existing', 'traction'].forEach((which) => {
      const title = which === 'existing' ? STRINGS.weekly.existingTitle : STRINGS.weekly.ideasTitle;
      const result = decideFigure(candidates, which, {
        title, cls: 'chart-weekly', height: 'weekly', fractional: true, axisTitle: STRINGS.weekly.axis,
        values: (points, data) => rollingAverage(points, data.chart.capped, data.curves.window_weeks),
      });
      if (result.drawn) drawn = true;
      add(pair, result.wrap);
    });
    if (drawn) add(block, weeklyCaption(candidates));
    return block;
  }

  // ---------------------------------------------------------------- Since the last analysis

  function sinceLines(current, previous) {
    const lines = [];
    const oldQuotes = new Set(previous.items.quotes.map((q) => q.quote_id));
    const oldSessions = new Set(previous.items.quotes.map((q) => q.session));
    const newQuotes = current.items.quotes.filter((q) => !oldQuotes.has(q.quote_id));
    const newSessions = new Set(newQuotes.map((q) => q.session).filter((s) => !oldSessions.has(s)));
    if (newQuotes.length) {
      const quotes = newQuotes.length === 1 ? 'quote' : 'quotes';
      lines.push(newSessions.size
        ? sub(STRINGS.sinceQuotes, { n: fmt(newQuotes.length), quotes, m: fmt(newSessions.size), sessions: newSessions.size === 1 ? 'session' : 'sessions' })
        : sub(STRINGS.sinceQuotesOnly, { n: fmt(newQuotes.length), quotes }));
    }
    const oldNeeds = new Set(previous.items.market.filter((i) => i.basis === 'fit_checked').map((i) => i.need_id));
    const newStored = current.items.market.filter((i) => i.basis === 'fit_checked' && !oldNeeds.has(i.need_id));
    if (newStored.length) lines.push(sub(STRINGS.sinceMarket, { n: fmt(newStored.length), solutions: newStored.length === 1 ? 'solution' : 'solutions' }));
    const strip = (value) => String(value).replace(/\.$/, '');
    if (previous.curves.verdict.value !== current.curves.verdict.value) {
      lines.push(sub(STRINGS.sinceCurve, { old: strip(previous.texts.verdict_short).toLowerCase(), new: strip(current.texts.verdict_short).toLowerCase() }));
    }
    if (previous.texts.customer_verdict !== current.texts.customer_verdict) {
      lines.push(sub(STRINGS.sinceCustomer, { old: previous.texts.customer_verdict.toLowerCase(), new: current.texts.customer_verdict.toLowerCase() }));
    }
    if (previous.texts.market_verdict !== current.texts.market_verdict) {
      lines.push(sub(STRINGS.sinceMarketVerdict, { old: previous.texts.market_verdict.toLowerCase(), new: current.texts.market_verdict.toLowerCase() }));
    }
    return {
      lines: lines.slice(0, 5),
      newQuoteIds: new Set(newQuotes.map((q) => q.id)),
      newMarketIds: new Set(newStored.map((i) => i.id)),
    };
  }

  // Pairs each candidate with its previous data file, when that file holds and is about the same problem.
  function matchPrevious(state) {
    const result = {};
    state.candidates.forEach((candidate, position) => {
      const name = state.mode === 'analyze' ? 'previous-data.js' : `previous-data-${candidate.letter}.js`;
      const entry = state.previous.find((p) => p.file === name);
      if (!entry) return;
      const data = entry.data;
      if (!data || SUPPORTED_DATA_VERSIONS.indexOf(data.schema_version) < 0) {
        record('note', 'PREVIOUS_DATA', name, 'The previous data has an unknown version, so Since the last analysis is left out.');
        return;
      }
      if (!checksumHolds(data)) {
        record('note', 'PREVIOUS_DATA', name, 'The checksum of the previous data does not hold, so Since the last analysis is left out.');
        return;
      }
      if (data.candidate_keys[position] !== candidate.data.candidate_keys[position]) {
        record('note', 'PREVIOUS_DATA', name, 'The previous data is about another problem, so Since the last analysis is left out.');
        return;
      }
      result[candidate.letter] = { data, since: sinceLines(candidate.data, data) };
      record('pass', 'PREVIOUS_DATA', name, 'The previous data holds and was compared.');
    });
    return result;
  }

  function sinceBlock(previousEntry, sources) {
    if (!previousEntry) return null;
    const box = h('div', 'since');
    add(box, tagged(h('h2', 'label', sub(STRINGS.sinceTitle, { date: dateOnly(previousEntry.data.generated_at) })), sources));
    const lines = previousEntry.since.lines.length ? previousEntry.since.lines : [STRINGS.sinceNothing];
    const list = add(box, h('ul'));
    lines.forEach((line) => add(list, h('li', null, line)));
    return box;
  }

  // Decide: one compact block for all candidates, one line per candidate with that candidate's lines joined.
  function decideSinceBlock(candidates, previousByLetter) {
    const entries = candidates.filter((candidate) => previousByLetter[candidate.letter]);
    if (entries.length === 0) return null;
    const box = h('div', 'since since-decide');
    const date = dateOnly(previousByLetter[entries[0].letter].data.generated_at);
    add(box, tagged(h('h2', 'label', sub(STRINGS.sinceTitle, { date })), decideSources(entries, () => true)));
    const list = add(box, h('ul'));
    entries.forEach((candidate) => {
      const previous = previousByLetter[candidate.letter];
      const item = add(list, h('li'));
      add(item, letterChip(candidate.letter));
      txt(item, ' ');
      txt(item, (previous.since.lines.length ? previous.since.lines : [STRINGS.sinceNothing]).join(' '));
    });
    return box;
  }

  // ---------------------------------------------------------------- Part A, the summary on two pages

  // Why an analysis is a Hypothesis: the key of STRINGS.statusMeaning.hypothesis, from the curve verdict and statuses.
  function hypothesisCause(data) {
    if (data.curves.verdict.value !== 'not_available') return 'weak';
    if (data.problem.kind === 'typed') return 'typed';
    if (data.curves.traction.status !== 'ready') return 'traction';
    if (data.curves.existing_solutions.status === 'not_applicable') return 'not_applicable';
    return 'existing';
  }

  // What a status means for this report and what would change it.
  function statusMeaning(status, mode, data) {
    const meaning = STRINGS.statusMeaning;
    if (status === 'insufficient') return sub(meaning.insufficient, { limit: assumptionPercent() });
    if (status === 'needs_review') return meaning.needs_review;
    if (mode === 'decide') return status === 'hypothesis' ? meaning.decideHypothesis : meaning.decideReady;
    return status === 'hypothesis' ? meaning.hypothesis[hypothesisCause(data)] : meaning.ready;
  }

  function statusClass(status) {
    return { ready: 'ready', hypothesis: 'hypothesis', needs_review: 'needs-review', insufficient: 'insufficient' }[status];
  }

  // A status text split into why and what would change it: the "It ..." sentence at its end, else the dash.
  function splitMeaning(meaning) {
    const match = /^([\s\S]*?\.)\s(It\s[\s\S]*)$/.exec(meaning);
    return match ? [match[1], match[2]] : [meaning, STRINGS.noChange];
  }

  // The status: two columns with no borders inside the recommendation card, "Why" and "What would change
  // it", one row per status. The card's head names the state; when there are two rows (a Needs review over a
  // hypothesis), each starts with its status word in bold, which links to the report status in How Continuum decides.
  function statusTable(statuses, mode, data) {
    const many = statuses.length > 1;
    const rows = statuses.map((status) => {
      const [why, change] = splitMeaning(statusMeaning(status, mode, data));
      if (!many) return [why, change];
      const cell = h('span');
      const word = add(cell, h('a', 'status lead', `${STRINGS.status[status]}.`));
      word.setAttribute('href', '#decides-status');
      txt(cell, ` ${why}`);
      return [cell, change];
    });
    return textTable(`status-table ${statusClass(statuses[0])}`, STRINGS.statusCols, rows);
  }

  // The recommendation card (the website's card, its border in the status colour): the eyebrow
  // "Recommendation" with its One-off box, and on its right "Report status", the state's badge and the link to How
  // Continuum decides, which explains each state; then the AI headline as its heading and the status lines.
  function recommendationCard(ctx, r, statuses, mode, data) {
    const cls = statusClass(ctx.status);
    const card = h('div', `card rec-card ${cls}`);
    const head = add(card, h('div', 'card-head'));
    const label = add(head, h('div', 'card-label'));
    add(label, h('p', 'eyebrow', STRINGS.recommendation));
    tagged(label, [ONE_OFF]);
    const state = add(head, h('div', 'status-group'));
    add(state, h('span', 'status-label', STRINGS.statusLabel));
    const badge = add(state, h('a', `badge status-badge ${cls}`, STRINGS.status[ctx.status]));
    badge.setAttribute('href', '#decides-status');
    const link = add(state, h('a', 'decides-link', STRINGS.decidesLink));
    link.setAttribute('href', '#decides-status');
    add(card, r.stringNode(ctx.text.summary.headline, 'summary.headline', 'h2'));
    add(card, statusTable(statuses, mode, data));
    return card;
  }

  // The two pages of the summary. Each is a fixed A4 box in report.css, so the page check measures what prints.
  function summaryPages() {
    return ['part-a-page-1', 'part-a-page-2'].map((id) => add($(id), h('div', 'a-page-content')));
  }

  // What the document is: an opportunity analysis, a problem analysis for a typed problem, or a decision.
  function documentTitle(mode, first) {
    if (mode === 'decide') return STRINGS.docTitle.decide;
    return first.problem.kind === 'typed' ? STRINGS.docTitle.typed : STRINGS.docTitle.analyze;
  }

  // The top of page 1: the chapter opener (the product as the eyebrow, the number and the title that names the
  // document), the problem under its label (an analysis: the problem statement in the body size; a decision: the list
  // of candidates), the recommendation card and the key, the legend of the labels (said once for the whole report).
  function summaryTop(page, ctx, r, top) {
    ctx.chapterHeads.a = chapter(page, CHAPTER_NUMBERS.a, documentTitle(ctx.mode, top.data), plain(top.data.product.name));
    add(page, h('p', 'eyebrow', top.problemLabel));
    add(page, top.problem);
    add(page, recommendationCard(ctx, r, top.statuses, ctx.mode, top.data));
    add(page, keyBlock(predictableLine(ctx.candidates), top.sentence, top.appUrl));
  }

  // A table head cell with its labels.
  function headCell(label, sources) {
    return tagged(h('th', null, label), sources);
  }

  // A table in the article's style: a lavender head row, then one row per entry. A cell is a text or a node.
  function textTable(cls, head, rows) {
    const table = h('table', cls);
    const headRow = add(add(table, h('thead')), h('tr'));
    head.forEach((cell) => add(headRow, typeof cell === 'string' ? h('th', null, cell) : cell));
    const body = add(table, h('tbody'));
    rows.forEach((row) => {
      const tr = add(body, h('tr'));
      row.forEach((cell) => {
        const td = add(tr, h('td'));
        if (typeof cell === 'string') td.textContent = cell;
        else if (cell) add(td, cell);
      });
    });
    return table;
  }

  // A verdict word and the sentence after it, as one text.
  function verdictText(verdict, sentence) {
    return sentence ? `${verdict}. ${sentence}` : verdict;
  }

  // An evidence cell: the verdict word in bold, then the sentence after it with each count in bold. `template`
  // is the data's sentence with its {figure:...} names, filled here.
  function verdictCell(verdict, template, r) {
    const node = leadText(template ? `${verdict}.` : verdict, null);
    if (template) r.fillCounts(node, ` ${template}`);
    return node;
  }

  function renderPartAAnalyze(ctx, r) {
    const { text, candidates, status, previousByLetter, notes } = ctx;
    const data = candidates[0].data;
    const [page1, page2] = summaryPages();
    // A Needs review over a hypothesis still says why the base is a Hypothesis, in a second row.
    const statuses = status === 'needs_review' && data.status === 'hypothesis' ? [status, 'hypothesis'] : [status];
    summaryTop(page1, ctx, r, {
      data, statuses, problemLabel: STRINGS.problemStatement, problem: h('p', 'statement', plain(data.problem.statement)),
      sentence: data.texts.fixed_vs_ai, appUrl: appUrlOf(data),
    });
    if (data.texts.stop_line) add(page1, h('div', 'note-line', r.fill(data.texts.stop_line)));

    // Page 1, the data: the curve verdict, the chart with what each line did, and the evidence.
    add(page1, combinedChart(data, r.fill, 'a', [h('p', 'verdict', data.texts.not_available_line || data.texts.verdict)]));
    const rec = text.options[text.recommended];
    const fileCount = notes && rec ? rec.files.length : null;
    const files = fileCount === null
      ? verdictCell(STRINGS.filesNone, null, r)
      : verdictCell(fileCount === 1 ? STRINGS.filesOne : sub(STRINGS.filesMany, { n: fmt(fileCount) }), STRINGS.filesListed, r);
    // Each column carries its label: market evidence from the saved research or a live market search, customer
    // evidence from the app, the files from the AI agent's reading of your code.
    const typed = isTyped(data);
    const marketSources = data.market.status !== 'ready' ? [] : [ownSource(data)];
    add(page1, textTable('evidence-table', [
      headCell(STRINGS.marketEvidence, marketSources),
      headCell(STRINGS.customerEvidence, typed ? [] : [PREDICTABLE]),
      headCell(STRINGS.filesTile, notes ? [ONE_OFF] : []),
    ], [[
      verdictCell(data.texts.market_verdict, data.texts.market_sub, r),
      verdictCell(data.texts.customer_verdict, data.texts.customer_sub, r),
      files,
    ]]));

    // Page 2 opens with the weekly activity, then the written part: what changed, the situation, the
    // recommendation, the risk, the exclusions and the next step.
    ctx.weekly = { block: add(page2, analysisWeekly(data)), slot: null };
    const since = sinceBlock(previousByLetter.A, [ownSource(data)]);
    if (since) add(page2, since);
    add(page2, r.block(STRINGS.situation, r.claimNode(text.summary.situation, 'summary.situation'), null, null, [ONE_OFF]));
    if (status !== 'insufficient' && rec) {
      const section = add(page2, h('div', 'block'));
      add(section, tagged(h('h2', null, STRINGS.recommendation), [ONE_OFF]));
      const box = add(section, h('div', `card recommendation ${statusClass(status)}`));
      if (ctx.blocked.options) {
        add(box, r.warningBox(ctx.blocked.options));
      } else {
        add(box, r.stringNode(rec.title, `options[${text.recommended}].title`, 'h3'));
        add(box, r.stringNode(rec.user_visible_change, `options[${text.recommended}].user_visible_change`, 'p'));
        add(box, r.claimNode(text.summary.recommendation, 'summary.recommendation'));
        add(box, r.claimNode(rec.why, `options[${text.recommended}].why`));
        add(box, patternLine(text, rec, r));
      }
    }
    const assumptions = countAssumptions(text, 'analyze');
    add(page2, h('p', 'confidence', [
      data.texts.verdict_short,
      sub(STRINGS.confidenceMarket, { v: data.texts.market_verdict.toLowerCase() }),
      sub(STRINGS.confidenceCustomer, { v: data.texts.customer_verdict.toLowerCase() }),
      assumptions === 0 ? STRINGS.assumptionsNone : assumptions === 1 ? STRINGS.assumptionsOne : sub(STRINGS.assumptionsMany, { n: fmt(assumptions) }),
    ].join(' ')));
    add(page2, textTable('summary-table', [STRINGS.mainRisk, STRINGS.excluded, STRINGS.nextStep].map((label) => headCell(label, [ONE_OFF])), [[
      r.claimNode(text.summary.main_risk, 'summary.main_risk'),
      r.stringNode(text.summary.excluded, 'summary.excluded'),
      r.stringNode(text.summary.next_step, 'summary.next_step'),
    ]]));
  }

  // The market pattern a recommendation follows: body text with the pattern name in bold, and one line on what a
  // market pattern is with a link to the patterns.
  function patternLine(text, option, r) {
    const line = h('p', 'pattern-line');
    if (option.pattern_id === 'novel') {
      txt(line, STRINGS.novel);
      return line;
    }
    const patterns = text.market_patterns.patterns || [];
    const pattern = patterns.find((p) => p.id === option.pattern_id);
    txt(line, `${STRINGS.followsPattern} `);
    if (pattern) add(line, r.stringNode(pattern.name, `market_patterns.patterns[${patterns.indexOf(pattern)}].name`, 'span', 'lead'));
    else txt(line, option.pattern_id);
    txt(line, `. ${STRINGS.patternExplain} `);
    const link = add(line, h('a', null, STRINGS.patternsHeading));
    link.setAttribute('href', '#market-patterns');
    txt(line, '.');
    return line;
  }

  function countAssumptions(text, mode) {
    const claims = [];
    if (mode === 'analyze') {
      claims.push(text.problem, text.current_state, text.goal_link, text.summary.situation, text.summary.recommendation, text.summary.main_risk);
      text.options.forEach((option) => claims.push(option.why));
      text.risks.forEach((risk) => claims.push(risk));
      (text.market_patterns.patterns || []).forEach((pattern) => claims.push(pattern.what_it_does));
    } else {
      text.candidates.forEach((candidate) => {
        claims.push(candidate.problem);
        candidate.for.forEach((claim) => claims.push(claim));
        candidate.against.forEach((claim) => claims.push(claim));
      });
      claims.push(text.why);
    }
    return claims.filter((claim) => claim && claim.assumption === true).length;
  }

  // ---------------------------------------------------------------- Part A (decide)

  function orderedCandidates(ctx) {
    const byLetter = {};
    ctx.candidates.forEach((candidate) => {
      byLetter[candidate.letter] = candidate;
    });
    const order = ctx.text.order.filter((letter) => byLetter[letter]);
    ctx.candidates.forEach((candidate) => {
      if (order.indexOf(candidate.letter) < 0) order.push(candidate.letter);
    });
    return order.map((letter) => byLetter[letter]);
  }

  function renderPartADecide(ctx, r) {
    const { text, candidates, status, previousByLetter } = ctx;
    const first = candidates[0].data;
    const [page1, page2] = summaryPages();
    // Page 1: the candidates with their curves in words in the place of the problem statement, the recommendation
    // card, the key, then both charts with a line per candidate.
    const ordered = orderedCandidates(ctx);
    const list = h('ol', 'candidates');
    summaryTop(page1, ctx, r, {
      data: first, statuses: [status], problemLabel: STRINGS.problemStatements, problem: list,
      sentence: first.texts.decide.fixed_vs_ai, appUrl: null,
    });
    ordered.forEach((candidate) => {
      const data = candidate.data;
      const row = add(list, h('li', 'candidate-row'));
      add(row, letterChip(candidate.letter));
      const body = add(row, h('div'));
      add(body, tagged(h('p', 'title-line', plain(data.problem.title)), [isTyped(data) ? LIVE : PREDICTABLE]));
      add(body, h('p', null, `${data.texts.verdict_short} ${r.fill(data.texts.directions_line)}`));
    });
    const charts = add(page1, h('div', 'charts-two'));
    add(charts, decideChart(candidates, 'existing'));
    add(charts, decideChart(candidates, 'traction'));

    // Page 2: the weekly activity, the decision, the evidence, what changed and the next step.
    ctx.weekly = { block: add(page2, decideWeekly(candidates)), slot: null };
    if (status !== 'insufficient') {
      const section = add(page2, h('div', 'block'));
      add(section, tagged(h('h2', null, STRINGS.recommendation), [ONE_OFF]));
      const box = add(section, h('div', `card recommendation ${statusClass(status)}`));
      add(box, h('h3', null, text.now ? sub(STRINGS.decideNow, { l: text.now }) : STRINGS.decideNone));
      const chosen = candidates.find((candidate) => candidate.letter === text.now);
      if (chosen) add(box, h('p', null, plain(chosen.data.problem.title)));
      add(box, h('p', null, `${STRINGS.orderPrefix} ${text.order.join(`, ${STRINGS.orderThen} `)}.`));
      add(box, r.claimNode(text.why, 'why'));
    }
    // Each candidate's column carries its own label: saved data, or a typed problem's live market search.
    const head = [h('th')].concat(ordered.map((candidate) => {
      const th = h('th');
      add(th, letterChip(candidate.letter));
      return tagged(th, [ownSource(candidate.data)]);
    }));
    add(page2, textTable('evidence-table decide', head, [
      [STRINGS.marketEvidence].concat(ordered.map((c) => verdictCell(c.data.texts.market_verdict, c.data.texts.market_sub, r))),
      [STRINGS.customerEvidence].concat(ordered.map((c) => verdictCell(c.data.texts.customer_verdict, c.data.texts.customer_sub, r))),
    ]));

    const sinceBlockDecide = decideSinceBlock(candidates, previousByLetter);
    if (sinceBlockDecide) add(page2, sinceBlockDecide);

    add(page2, r.block(STRINGS.nextStep, r.stringNode(text.summary.next_step, 'summary.next_step'), null, null, [ONE_OFF]));
    if (!text.now && text.collect.length) {
      const collect = h('ul');
      text.collect.forEach((question, i) => add(collect, r.stringNode(question, `collect[${i}]`, 'li')));
      add(page2, r.block(STRINGS.collectHeading, collect, null, null, [ONE_OFF]));
    }
  }

  // ---------------------------------------------------------------- Part B

  // A section heading with its labels.
  function heading(root, tagName, text, sources) {
    return add(root, tagged(h(tagName, null, text), sources));
  }

  function dossier(ctx, r, candidate, root, options) {
    const data = candidate.data;
    const fill = r.fill;
    const since = ctx.previousByLetter[candidate.letter] ? ctx.previousByLetter[candidate.letter].since : null;
    const typed = data.problem.kind === 'typed';

    heading(root, 'h2', STRINGS.problemHeading, [ownSource(data)]);
    const box = add(root, h('div', 'box'));
    add(box, h('div', 'item-title', plain(data.problem.title)));
    const badges = add(box, h('div', 'badges'));
    add(badges, h('span', 'badge', STRINGS.backlog[data.problem.backlog]));
    add(badges, h('span', 'badge', STRINGS.state[data.problem.state] || data.problem.state));
    if (typed) add(badges, h('span', 'badge live', data.texts.labels.live_short));
    const statement = add(box, h('p'));
    add(statement, h('span', 'cite', data.problem.id));
    txt(statement, ` ${plain(data.problem.statement)}`);
    add(box, h('div', 'small', STRINGS.statementFrom[data.problem.statement_from] || ''));
    if (data.problem.app_url) {
      const link = add(box, h('div', 'small'));
      add(link, linkOrText(data.problem.app_url, STRINGS.openInApp));
    }
    if (typed) add(box, h('div', 'small', data.texts.no_saved_research));

    if (data.items.notes.length) {
      heading(root, 'h3', STRINGS.notesHeading, [PREDICTABLE]);
      data.items.notes.forEach((note) => {
        const entry = add(root, h('div', 'box'));
        add(entry, h('div', 'quote-meta', note.added_on ? sub(STRINGS.noteAdded, { date: note.added_on }) : STRINGS.undated));
        add(entry, h('p', null, plain(note.text)));
      });
    }

    if (options.analysis && data.status === 'hypothesis') {
      const hyp = add(root, h('div', 'box hypothesis-box'));
      add(hyp, h('p', null, `${STRINGS.status.hypothesis}. ${statusMeaning('hypothesis', 'analyze', data)}`));
      add(hyp, h('p', null, STRINGS.collectHeading));
      const list = add(hyp, h('ul'));
      ctx.text.collect.forEach((question, i) => add(list, r.stringNode(question, `collect[${i}]`, 'li')));
    }

    // The curves first.
    heading(root, 'h2', STRINGS.curvesHeading, curveSources(data, 'both'));
    add(root, h('p', null, data.texts.not_available_line || data.texts.verdict));
    add(root, combinedChart(data, fill, 'b'));
    const table = add(root, h('table'));
    const headRow = add(add(table, h('thead')), h('tr'));
    STRINGS.windowCols.forEach((col, i) => add(headRow, h('th', i >= 1 && i <= 3 ? 'num' : null, col)));
    const body = add(table, h('tbody'));
    const curveRow = (label, curve, basis, word) => {
      const row = add(body, h('tr'));
      add(row, h('td', null, `${label} ${curve.id}`));
      add(row, h('td', 'num', curve.status === 'ready' ? fmt(curve.total) : '–'));
      add(row, h('td', 'num', curve.status === 'ready' ? fmt(curve.added_recent) : '–'));
      add(row, h('td', 'num', curve.status === 'ready' ? fmt(curve.added_previous) : '–'));
      add(row, h('td', null, word));
      add(row, h('td', null, basis));
      add(row, h('td', 'nowrap', curve.first_week || '–'));
      add(row, h('td', 'nowrap', data.curves.window_end));
    };
    curveRow(STRINGS.traction, data.curves.traction, STRINGS.tractionBasis, data.texts.traction_word);
    curveRow(STRINGS.existingSolutions, data.curves.existing_solutions, STRINGS.basis[data.curves.existing_solutions.basis] || '', data.texts.existing_word);
    add(root, h('div', 'caption', fill(data.texts.window_note)));
    add(root, singleChart(data, 'existing', fill));
    add(root, singleChart(data, 'traction', fill));
    // Where the weekly activity goes when it does not fit the summary.
    if (options.analysis && ctx.weekly) ctx.weekly.slot = add(root, h('div', 'weekly-slot'));

    // Customer evidence.
    heading(root, 'h2', STRINGS.customerHeading, typed ? [] : [PREDICTABLE]);
    if (typed || data.items.quotes.length === 0) {
      add(root, h('p', null, data.texts.no_customer_data));
    } else {
      add(root, h('p', null, verdictText(data.texts.customer_verdict, fill(data.texts.customer_sub))));
      const anchors = anchorsByQuote(ctx);
      const readFrom = {};
      if (options.analysis) {
        (ctx.text.read_from_text || []).forEach((entry, i) => {
          (readFrom[entry.quote] = readFrom[entry.quote] || []).push({ entry, i });
        });
      }
      const sessions = [];
      const bySession = {};
      data.items.quotes.forEach((quote) => {
        if (!bySession[quote.session]) {
          bySession[quote.session] = [];
          sessions.push(quote.session);
        }
        bySession[quote.session].push(quote);
      });
      sessions.forEach((session) => {
        const group = add(root, h('div', 'session'));
        const quotes = bySession[session];
        const head = add(group, h('div', 'session-head'));
        lines(head, [`${STRINGS.sessionLabel} ${String(session).slice(0, 8)}`, STRINGS.authorType[quotes[0].author_type] || STRINGS.authorType.unknown]);
        quotes.forEach((quote) => {
          const row = add(group, h('div', 'quote'));
          const idCell = add(row, h('div', 'quote-id'));
          const idNode = add(idCell, h('span', null, quote.id));
          idNode.setAttribute('id', `q-${quote.id}`);
          const textCell = add(row, h('div'));
          const quoteText = add(textCell, h('div'));
          markAnchors(quoteText, plain(quote.quote), anchors[quote.id] || []);
          const meta = add(textCell, h('div', 'quote-meta'));
          const parts = [quote.added_on ? sub(STRINGS.added, { date: quote.added_on }) : STRINGS.undated];
          if (quote.source) parts.push(sub(STRINGS.sourceLabel, { s: quote.source }));
          if (quote.author_type !== quotes[0].author_type) parts.push(STRINGS.authorType[quote.author_type] || STRINGS.authorType.unknown);
          lines(meta, parts);
          if (since && since.newQuoteIds.has(quote.id)) add(meta, h('span', 'badge new', STRINGS.newBadge));
          if (quote.flag === 'possible_instruction') add(textCell, h('span', 'badge flag', STRINGS.flagLabel));
          (readFrom[quote.id] || []).forEach(({ entry, i }) => {
            if (ctx.blocked[`read_from_text[${i}]`]) {
              add(textCell, r.warningBox(ctx.blocked[`read_from_text[${i}]`]));
              return;
            }
            const read = add(textCell, h('div', 'quote-meta'));
            const bits = [STRINGS.readFromText];
            if (entry.company) bits.push(sub(STRINGS.readCompany, { c: entry.company }));
            if (entry.said_on) bits.push(sub(STRINGS.readSaidOn, { d: entry.said_on }));
            txt(read, `${bits.join('. ')}.`);
          });
        });
      });
      if (data.figures[`${candidate.letter}.quotes.not_read`] && data.figures[`${candidate.letter}.quotes.not_read`].value > 0) {
        add(root, h('p', 'more', fill(data.texts.quotes_more)));
      }
    }

    // Linked ideas.
    if (!typed) {
      heading(root, 'h2', STRINGS.ideasHeading, [PREDICTABLE]);
      if (data.items.ideas.length === 0) {
        add(root, h('p', null, STRINGS.noIdeas));
      } else {
        if (data.texts.ideas_newest_note) add(root, h('p', 'small', fill(data.texts.ideas_newest_note)));
        const list = add(root, h('ul', 'columns-2'));
        data.items.ideas.forEach((idea) => {
          const li = add(list, h('li'));
          txt(li, `${plain(idea.name)} `);
          add(li, h('span', 'badge', STRINGS.ideaStatus[idea.status] || idea.status));
        });
        const notRead = data.figures[`${candidate.letter}.ideas.not_read`];
        if (notRead && notRead.value > 0) add(root, h('p', 'more', fill(data.texts.ideas_more)));
      }
      if (data.texts.ideas_archived) add(root, h('p', 'small', fill(data.texts.ideas_archived)));
    }

    // Exploration in Compare. The connected data's latest events are not printed; the data still holds them.
    if (data.progress) {
      heading(root, 'h2', STRINGS.explorationHeading, [PREDICTABLE]);
      const chatTable = add(root, h('table', 'compact'));
      const chatHead = add(add(chatTable, h('thead')), h('tr'));
      add(chatHead, h('th', null, STRINGS.chatCols[0]));
      add(chatHead, h('th', 'num', STRINGS.chatCols[1]));
      const chatBody = add(chatTable, h('tbody'));
      CHAT_TYPES.forEach((type) => {
        const row = add(chatBody, h('tr'));
        add(row, h('td', null, (data.texts.labels.chat_types || {})[type] || type));
        add(row, h('td', 'num', fmt(data.progress.chat[type].user_messages_count)));
      });
      add(root, h('p', 'small', sub(STRINGS.timeSpent, { m: fmt(Math.round(data.progress.exploration_seconds / 60)) })));
    }

    // Saved research, then the live search part.
    const stored = data.items.market.filter((item) => item.basis === 'fit_checked');
    const live = data.items.market.filter((item) => item.basis === 'search');
    if (!typed) {
      heading(root, 'h2', data.texts.labels.stored_heading, data.market.status === 'ready' || stored.length ? [PREDICTABLE] : []);
      add(root, h('p', null, verdictText(data.texts.market_verdict, fill(data.texts.market_sub))));
      if (stored.length === 0) add(root, h('p', null, STRINGS.noStored));
      stored.forEach((item) => add(root, marketItem(item, since)));
      const notRead = data.figures[`${candidate.letter}.market.items_not_read`];
      if (notRead && notRead.value > 0) add(root, h('p', 'more', fill(data.texts.market_more)));
    }
    if (live.length || typed) {
      // The One-off box replaces the line under the heading, which already names the source.
      heading(root, typed ? 'h2' : 'h3', data.texts.labels.live_heading, live.length || typed ? [ONE_OFF] : []);
      if (typed) {
        add(root, h('p', null, verdictText(data.texts.market_verdict, fill(data.texts.market_sub))));
      }
      live.forEach((item) => add(root, marketItem(item, null, data.texts.labels.live_item_labels)));
    }
  }

  function anchorsByQuote(ctx) {
    const result = {};
    const visit = (claim) => {
      if (!claim || !claim.cites) return;
      claim.cites.forEach((cite) => {
        if (cite.anchor) (result[cite.id] = result[cite.id] || []).push(cite.anchor);
      });
    };
    const text = ctx.text;
    if (ctx.mode === 'analyze') {
      [text.problem, text.current_state, text.goal_link, text.summary.situation, text.summary.recommendation, text.summary.main_risk]
        .forEach(visit);
      text.options.forEach((option) => visit(option.why));
      text.risks.forEach(visit);
      (text.market_patterns.patterns || []).forEach((pattern) => visit(pattern.what_it_does));
      (text.read_from_text || []).forEach((entry) => (result[entry.quote] = result[entry.quote] || []).push(entry.anchor));
    } else {
      text.candidates.forEach((candidate) => {
        visit(candidate.problem);
        candidate.for.forEach(visit);
        candidate.against.forEach(visit);
      });
      visit(text.why);
    }
    return result;
  }

  // Writes a text with every anchor found in it marked bold and underlined. Text nodes only.
  function markAnchors(node, value, anchors) {
    const lower = value.toLowerCase();
    const ranges = [];
    anchors.forEach((anchor) => {
      const at = lower.indexOf(String(anchor).toLowerCase().replace(/\s+/g, ' ').trim());
      if (at >= 0) ranges.push([at, at + String(anchor).trim().length]);
    });
    ranges.sort((a, b) => a[0] - b[0]);
    let pos = 0;
    ranges.forEach(([start, end]) => {
      if (start < pos) return;
      txt(node, value.slice(pos, start));
      add(node, h('span', 'anchor-mark', value.slice(start, end)));
      pos = end;
    });
    txt(node, value.slice(pos));
  }

  function marketItem(item, since, liveLabels, withoutId) {
    const row = h('div', withoutId ? null : 'item');
    let body = row;
    if (!withoutId) {
      const idCell = add(row, h('div', 'quote-id'));
      add(idCell, h('span', null, item.id));
      body = add(row, h('div'));
    }
    const title = add(body, h('div', 'item-title'));
    lines(title, [plain(item.company) || STRINGS.companyUnknown].concat(item.product ? [plain(item.product)] : []));
    if (since && since.newMarketIds.has(item.id)) add(title, h('span', 'badge new', STRINGS.newBadge));
    const shipped = plain(item.basis === 'search' ? item.shipped_original : item.what_they_shipped);
    if (shipped) {
      add(body, h('div', null, `${STRINGS.shippedLabel}. ${shipped}`));
    }
    if (item.pain_point) {
      add(body, h('div', null, `${STRINGS.painPointLabel}. ${plain(item.pain_point)}`));
    }
    const meta = add(body, h('div', 'quote-meta'));
    const bits = [];
    if (item.sector) bits.push(`${STRINGS.sectorLabel} ${plain(item.sector)}`);
    if (item.released_at) bits.push(sub(STRINGS.released, { date: item.released_at }));
    lines(meta, bits);
    if (liveLabels && item.label) add(body, h('span', 'badge live', liveLabels[item.label] || item.label));
    return row;
  }

  function renderAgentSections(ctx, r, root) {
    const { text, notes, mode } = ctx;
    if (mode === 'analyze') {
      heading(root, 'h2', STRINGS.patternsHeading, [ONE_OFF]).setAttribute('id', 'market-patterns');
      const patterns = text.market_patterns.patterns || [];
      if (text.market_patterns.white_space || patterns.length === 0) {
        add(root, h('p', null, STRINGS.whiteSpace));
        if (text.market_patterns.white_space_reason) {
          add(root, r.stringNode(text.market_patterns.white_space_reason, 'market_patterns.white_space_reason'));
        }
      }
      patterns.forEach((pattern, i) => {
        const box = add(root, h('div', 'box'));
        const title = add(box, h('div', 'item-title'));
        lines(title, [pattern.id, r.stringNode(pattern.name, `market_patterns.patterns[${i}].name`, 'span')]);
        add(box, r.claimNode(pattern.what_it_does, `market_patterns.patterns[${i}].what_it_does`));
        if (pattern.gaps.length) {
          add(box, h('p', null, STRINGS.gapsLabel));
          const list = add(box, h('ul'));
          pattern.gaps.forEach((gap, j) => add(list, r.stringNode(gap, `market_patterns.patterns[${i}].gaps[${j}]`, 'li')));
        }
      });
    }

    if (notes) {
      heading(root, 'h2', STRINGS.codeHeading, [ONE_OFF]);
      if (mode === 'analyze' && text.current_state) add(root, r.claimNode(text.current_state, 'current_state'));
      notes.files.forEach((file) => {
        const row = add(root, h('div', 'item'));
        const idCell = add(row, h('div', 'quote-id'));
        const idNode = add(idCell, h('span', null, file.id));
        idNode.setAttribute('id', `code-${file.id}`);
        const body = add(row, h('div'));
        add(body, lines(h('div', 'code-path'), [file.path, file.lines, file.role]));
        add(body, h('div', null, file.note));
      });
      if (notes.gaps.length) {
        heading(root, 'h3', STRINGS.codeGaps, [ONE_OFF]);
        const list = add(root, h('ul'));
        notes.gaps.forEach((gap) => add(list, h('li', null, gap)));
      }
    }

    heading(root, 'h2', STRINGS.qaHeading, [{ kind: 'one-off', note: STRINGS.tagNotes.chat }]);
    if (text.answers.length === 0) add(root, h('p', null, STRINGS.noQa));
    else {
      text.answers.forEach((answer, i) => {
        const box = add(root, h('div', 'box'));
        const q = add(box, h('div', 'item-title'));
        lines(q, [answer.id, r.stringNode(answer.question, `answers[${i}].question`, 'span')]);
        add(box, h('p', null, answer.answer));
      });
    }

    if (mode === 'analyze') {
      heading(root, 'h2', STRINGS.optionsHeading, [ONE_OFF]);
      if (ctx.blocked.options) add(root, r.warningBox(ctx.blocked.options));
      else {
        text.options.forEach((option, i) => {
          const box = add(root, h('div', 'box'));
          const title = add(box, h('div', 'item-title'));
          add(title, r.stringNode(option.title, `options[${i}].title`, 'span'));
          if (i === text.recommended) add(title, h('span', 'badge new', STRINGS.recommendedBadge));
          add(box, r.stringNode(option.user_visible_change, `options[${i}].user_visible_change`));
          add(box, r.claimNode(option.why, `options[${i}].why`));
          add(box, patternLine(text, option, r));
          if (option.files.length) add(box, h('p', 'meta', `${STRINGS.filesLabel} ${option.files.join(', ')}`));
        });
      }
      heading(root, 'h3', STRINGS.notNowHeading, [ONE_OFF]);
      const notNow = add(root, h('ul'));
      text.not_now.forEach((value, i) => add(notNow, r.stringNode(value, `not_now[${i}]`, 'li')));
      heading(root, 'h3', STRINGS.risksHeading, [ONE_OFF]);
      if (text.risks.length === 0) add(root, h('p', null, STRINGS.noRisks));
      text.risks.forEach((risk, i) => add(root, r.claimNode(risk, `risks[${i}]`)));
      heading(root, 'h3', STRINGS.nextStepsHeading, [ONE_OFF]);
      add(root, r.stringNode(text.summary.next_step, 'summary.next_step'));
      if (text.collect.length) {
        heading(root, 'h4', STRINGS.collectHeading, [ONE_OFF]);
        const list = add(root, h('ul'));
        text.collect.forEach((question, i) => add(list, r.stringNode(question, `collect[${i}]`, 'li')));
      }
    }
  }

  // Product goals: the first section of the evidence chapter, from the product settings in the app. In an
  // analysis the AI agent's sentence on how the problem serves them follows, with its own One-off box.
  function goalsSection(ctx, r, root) {
    const firstData = ctx.candidates[0].data;
    heading(root, 'h2', STRINGS.goalsHeading, [{ kind: 'predictable', note: STRINGS.tagNotes.settings }]);
    const product = firstData.product;
    const goals = add(root, h('table'));
    const goalsBody = add(goals, h('tbody'));
    const goalRow = (label, id, value) => {
      const row = add(goalsBody, h('tr'));
      add(row, h('td', null, `${label} ${id}`));
      const cell = add(row, h('td'));
      if (Array.isArray(value)) lines(cell, value.length ? value : [STRINGS.notSet]);
      else txt(cell, value || STRINGS.notSet);
    };
    goalRow(STRINGS.vision, product.vision.id, plain(product.vision.text));
    goalRow(STRINGS.northStar, product.north_star.id, plain(product.north_star.text));
    goalRow(STRINGS.goals, product.goals.id, goalTexts(firstData));
    if (ctx.mode === 'analyze') add(root, oneOffFirst(r.claimNode(ctx.text.goal_link, 'goal_link')));
  }

  function renderPartB(ctx, r) {
    const root = $('part-b');
    ctx.chapterHeads.b = chapter(root, CHAPTER_NUMBERS.b, STRINGS.partBTitle, plain(ctx.candidates[0].data.product.name));
    add(root, h('p', 'part-intro', STRINGS.partBIntro));
    goalsSection(ctx, r, root);
    if (ctx.mode === 'analyze') {
      dossier(ctx, r, ctx.candidates[0], root, { analysis: true });
      renderAgentSections(ctx, r, root);
      return;
    }
    // Decide: the side-by-side table, then one dossier per candidate in the decided order.
    const ordered = orderedCandidates(ctx);
    const table = add(root, h('table', 'side-table'));
    const head = add(add(table, h('thead')), h('tr'));
    add(head, h('th', null, STRINGS.sideCols));
    // Each candidate's column carries its colour.
    ordered.forEach((candidate) => {
      const th = add(head, h('th', `cand-col cand-${candidate.letter.toLowerCase()}`));
      add(th, letterChip(candidate.letter));
      tagged(th, [ownSource(candidate.data)]);
    });
    const body = add(table, h('tbody'));
    const row = (label, valueOf) => {
      const tr = add(body, h('tr'));
      add(tr, h('td', null, label));
      ordered.forEach((candidate) => add(tr, h('td', null, valueOf(candidate.data, candidate.letter))));
    };
    row(STRINGS.sideRows.problem, (data) => plain(data.problem.title));
    row(STRINGS.sideRows.curve, (data) => data.texts.verdict_short);
    row(STRINGS.traction, (data) =>
      data.problem.kind === 'typed'
        ? data.texts.traction_word
        : `${data.texts.traction_word}, ${fmt(data.curves.traction.added_recent)} ${STRINGS.sideRows.recent}`);
    row(STRINGS.existingSolutions, (data) =>
      data.curves.existing_solutions.status === 'ready'
        ? `${data.texts.existing_word}, ${fmt(data.curves.existing_solutions.added_recent)} ${STRINGS.sideRows.recent}`
        : data.texts.existing_word);
    row(STRINGS.marketEvidence, (data) => `${data.texts.market_verdict}. ${STRINGS.basis[data.market.basis] || ''}.`);
    row(STRINGS.sideRows.companies, (data, letter) => (data.figures[`${letter}.market.companies`] || { text: '0' }).text);
    row(STRINGS.sideRows.sessions, (data, letter) => (data.figures[`${letter}.customer.sessions`] || { text: '0' }).text);
    row(STRINGS.sideRows.goals, (data, letter) => (citesProductFor(ctx.text, letter) ? STRINGS.yes : STRINGS.no));
    // Where the weekly activity goes when it does not fit the summary.
    if (ctx.weekly) ctx.weekly.slot = add(root, h('div', 'weekly-slot'));

    ordered.forEach((candidate) => {
      const section = add(root, h('section', 'dossier'));
      const index = ctx.text.candidates.findIndex((c) => c.id === candidate.letter);
      const title = add(section, h('h1', 'part-title candidate-head'));
      add(title, letterChip(candidate.letter));
      txt(title, plain(candidate.data.problem.title));
      if (index >= 0) {
        const textCandidate = ctx.text.candidates[index];
        add(section, oneOffFirst(r.claimNode(textCandidate.problem, `candidates[${index}].problem`)));
        const grid = add(section, h('div', 'summary-grid'));
        const forList = h('div');
        textCandidate.for.forEach((claim, j) => add(forList, r.claimNode(claim, `candidates[${index}].for[${j}]`)));
        const againstList = h('div');
        textCandidate.against.forEach((claim, j) => add(againstList, r.claimNode(claim, `candidates[${index}].against[${j}]`)));
        add(grid, r.block(STRINGS.candidateFor, forList, null, 'h3', [ONE_OFF]));
        add(grid, r.block(STRINGS.candidateAgainst, againstList, null, 'h3', [ONE_OFF]));
      }
      dossier(ctx, r, candidate, section, { analysis: false });
    });
    const shared = add(root, h('section', 'dossier'));
    renderAgentSections(ctx, r, shared);
  }

  function citesProductFor(text, letter) {
    const candidate = text.candidates.find((c) => c.id === letter);
    if (!candidate) return false;
    const claims = [candidate.problem].concat(candidate.for, candidate.against);
    return claims.some((claim) => claim.cites.some((cite) => /^E:V[1-3]$/.test(cite.id)));
  }

  // ---------------------------------------------------------------- Part C

  function renderPartC(ctx, r) {
    const root = $('part-c');
    const candidates = ctx.candidates || [];
    const chapterHead = chapter(root, CHAPTER_NUMBERS.c, STRINGS.partCTitle, candidates.length ? plain(candidates[0].data.product.name) : null);
    if (ctx.chapterHeads) ctx.chapterHeads.c = chapterHead;
    const versions = candidates.length
      ? Array.from(new Set(candidates.map((c) => c.data.schema_version))).join(', ')
      : '–';
    const built = candidates.length ? dateOnly(candidates[0].data.generated_at) : '–';
    add(root, h('p', null, sub(STRINGS.versionsLine, { t: TEMPLATE_VERSION, d: versions, date: built })));

    if (candidates.length && ctx.text) {
      const live = candidates.some((candidate) => candidate.data.problem.kind === 'typed' || candidate.data.live);
      const own = candidates.some((candidate) => candidate.data.problem.kind !== 'typed');
      heading(root, 'h2', STRINGS.computedHeading, (own ? [PREDICTABLE] : []).concat(live ? [LIVE] : []));
      if (own) add(root, h('p', null, STRINGS.computedText));
      if (live) add(root, h('p', null, STRINGS.computedLive));
      heading(root, 'h2', STRINGS.agentHeading, [ONE_OFF]);
      add(root, h('p', null, STRINGS.agentText));
      heading(root, 'h2', STRINGS.renderHeading, [PREDICTABLE]);
      const list = add(root, h('ul'));
      STRINGS.renderList.forEach((line) => add(list, h('li', null, line)));

      heading(root, 'h2', STRINGS.readHeading, (own ? [PREDICTABLE] : []).concat(live ? [LIVE] : []));
      candidates.forEach((candidate) => {
        if (candidates.length > 1) {
          const head = add(root, h('h3', 'candidate-head'));
          add(head, letterChip(candidate.letter));
          txt(head, plain(candidate.data.problem.title));
        }
        const lines = add(root, h('ul'));
        (candidate.data.texts.method || []).forEach((line) => add(lines, h('li', null, r.fill(line))));
      });

      heading(root, 'h2', STRINGS.notCheckedHeading, [ONE_OFF]);
      const notChecked = add(root, h('ul'));
      STRINGS.notCheckedList.forEach((line) => add(notChecked, h('li', null, line)));
      add(root, h('p', null, STRINGS.codeSentence));
      add(root, h('p', null, STRINGS.checksProve));
    }

    add(root, h('h2', null, STRINGS.checksHeading));
    checksSummaryNode = add(root, h('p'));
    const table = add(root, h('table'));
    const head = add(add(table, h('thead')), h('tr'));
    STRINGS.checksCols.forEach((col) => add(head, h('th', null, col)));
    checksTableBody = add(table, h('tbody'));

    if (candidates.length && ctx.text && r) {
      add(root, h('h2', null, STRINGS.indexHeading));
      const ids = Array.from(r.cited).sort(compareIds);
      if (ids.length === 0) add(root, h('p', null, STRINGS.indexNone));
      ids.forEach((id) => {
        const entry = add(root, h('div', 'index-entry'));
        const idCell = add(entry, h('div', 'quote-id', id));
        idCell.setAttribute('id', `idx-${id}`);
        add(entry, indexText(ctx, r, id));
      });
    }
  }

  function compareIds(a, b) {
    const key = (id) => id.replace(/[0-9]+/g, (digits) => digits.padStart(5, '0'));
    return key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0;
  }

  function indexText(ctx, r, id) {
    const node = h('div');
    const target = ctx.index[id];
    if (target) {
      add(node, h('div', 'small', STRINGS.kind[target.kind] || ''));
      if (target.kind === 'quote') {
        txt(node, target.text);
        const meta = add(node, h('div', 'quote-meta'));
        lines(meta, [`${STRINGS.sessionLabel} ${String(target.session).slice(0, 8)}`, target.item.added_on ? sub(STRINGS.added, { date: target.item.added_on }) : STRINGS.undated]);
      } else if (target.kind === 'market') {
        add(node, marketItem(target.item, null, target.item.basis === 'search' ? labelsOf(ctx, target.letter).live_item_labels : null, true));
      } else if (target.kind === 'curve') {
        const data = target.data;
        txt(node, r.fill(target.curve === 'traction' ? data.texts.traction_series : data.texts.existing_series));
      } else if (target.kind === 'vision') {
        txt(node, `${target.label}. ${target.text || STRINGS.notSet}`);
      } else {
        if (target.title) add(node, h('div', null, target.title));
        txt(node, target.text);
      }
      return node;
    }
    const answer = (ctx.text.answers || []).find((a) => a.id === id);
    if (answer) {
      add(node, h('div', 'small', STRINGS.answerAsReported));
      add(node, h('div', null, answer.question));
      txt(node, answer.answer);
      return node;
    }
    const file = ctx.notes ? ctx.notes.files.find((f) => f.id === id) : null;
    if (file) {
      add(node, h('div', 'small', STRINGS.kind.code));
      add(node, lines(h('div', 'code-path'), [file.path, file.lines]));
      txt(node, file.note);
    }
    return node;
  }

  function labelsOf(ctx, letter) {
    const candidate = ctx.candidates.find((c) => c.letter === letter) || ctx.candidates[0];
    return candidate.data.texts.labels;
  }

  // ---------------------------------------------------------------- How Continuum decides

  // The last part of every analysis and decision: every state word with its rule and whether it is predictable. The
  // report status says what each state means and what changes it; the curve directions say the rules in words.
  function renderDecides(ctx) {
    const root = $('part-d');
    root.hidden = false;
    const words = STRINGS.decides;
    const weeks = fmt(ctx.candidates[0].data.curves.window_weeks);
    chapter(root, CHAPTER_NUMBERS.d, words.title, plain(ctx.candidates[0].data.product.name));
    add(root, h('p', 'part-intro', words.intro));
    // The two words, in the boxes of the key.
    [[PREDICTABLE, words.kindPredictable], [ONE_OFF, words.kindOneOff]].forEach(([source, sentence]) => {
      const line = add(root, h('p', 'decides-kind'));
      add(line, tagNode(source, true));
      txt(line, ` ${sentence}`);
    });

    const table = (headingText, id, cols, rows) => {
      const title = add(root, h('h2', null, headingText));
      if (id) title.setAttribute('id', id);
      const node = add(root, h('table', 'decides-table'));
      const head = add(add(node, h('thead')), h('tr'));
      cols.forEach((col) => add(head, h('th', null, col)));
      const body = add(node, h('tbody'));
      rows.forEach((cells) => {
        const tr = add(body, h('tr'));
        cells.forEach((cell) => add(tr, h('td', null, cell)));
      });
    };
    const statusRow = (key, from) => [STRINGS.status[key], key === 'insufficient' ? sub(words.states[key], { limit: assumptionPercent() }) : words.states[key], words.statesChange[key], from];
    table(words.statesHeading, 'decides-status', words.statesCols, [
      statusRow('ready', words.fromData),
      statusRow('hypothesis', words.fromData),
      statusRow('needs_review', words.fromText),
      statusRow('insufficient', words.fromText),
    ]);
    const rule = (key) => sub(words.directionRules[key], { added: fmt(RULE_VALUES.curveMinAdded), weeks });
    table(words.directionsHeading, 'decides-directions', words.directionsCols,
      ['rising', 'slowing', 'flat', 'too_new', 'none', 'not_available'].map((key) => [words.directionNames[key], rule(key)]));
    add(root, h('p', 'small', sub(words.directionsNote, { weeks })));
    table(words.verdictsHeading, null, words.verdictsCols,
      ['strong_case', 'market_moving', 'market_led', 'weak', 'not_available'].map((key) => [words.verdictNames[key], words.verdicts[key], words.fromData]));
    add(root, h('p', 'small', words.typedNote));

    add(root, h('h2', null, words.wordsHeading));
    // One paragraph per family, its name first.
    const line = (value) => add(root, h('p', null, value));
    line(sub(words.market, { companies: fmt(RULE_VALUES.marketStrongCompanies), months: fmt(RULE_VALUES.marketRecentMonths) }));
    line(sub(words.customer, {
      sessions: fmt(RULE_VALUES.customerStrongSessions),
      days: fmt(RULE_VALUES.customerRecentDays),
      moderate: fmt(RULE_VALUES.customerModerateSessions),
    }));
    line(words.kindsLine);
  }

  // ---------------------------------------------------------------- warning page

  function showWarningPage(message) {
    const page = $('warning-page');
    page.hidden = false;
    add(page, h('h1', null, STRINGS.pageTitle));
    add(page, h('p', null, message));
    add(page, h('p', null, STRINGS.pageMore));
    $('part-a').hidden = true;
    $('part-b').hidden = true;
  }

  // ---------------------------------------------------------------- two-page check

  function pageFits(id) {
    const box = $(id);
    const content = box.firstElementChild;
    return !content || content.scrollHeight <= box.clientHeight + 1;
  }

  // The summary (Part A) is two fixed A4 boxes; each must hold its content, measured after the fonts load. The weekly
  // activity opens page 2 only while page 2 still holds the rest; otherwise it moves to its place in Part B.
  function twoPagesCheck(ctx) {
    if (!doc.fonts || !doc.fonts.ready) {
      record('skipped', 'TWO_PAGES', 'summary', 'The pages could not be measured here, so the two-page check did not run.');
      writeChecks();
      return;
    }
    doc.fonts.ready.then(() => {
      const weekly = ctx.weekly;
      if (weekly && weekly.slot && !pageFits('part-a-page-2')) weekly.slot.appendChild(weekly.block);
      const fits = ['part-a-page-1', 'part-a-page-2'].every(pageFits);
      if (fits) record('pass', 'TWO_PAGES', 'summary', 'The summary fits in two pages.');
      else {
        record('fail', 'TWO_PAGES', 'summary', STRINGS.twoPagesFail);
        add($('part-c'), h('div', 'warning-box', STRINGS.twoPagesFail));
      }
      writeChecks();
    });
  }

  // ---------------------------------------------------------------- main

  function main() {
    if (!taken) throw new Error('The collected files were taken before render.js ran.');
    const state = loadData();
    if (state.page) {
      showWarningPage(state.page);
      renderPartC({}, null);
      writeChecks();
      return;
    }
    const { mode, candidates } = state;
    const first = candidates[0].data;
    // The running header: only the title of the document.
    add($('running-header'), h('span', 'header-part', documentTitle(mode, first)));

    // V1, the shape of the agent's text and code notes.
    const schema = collected.schema[0];
    const textEntry = collected.texts.length === 1 ? collected.texts[0].data : null;
    const notesEntry = collected.codeNotes.length === 1 ? collected.codeNotes[0].data : null;
    const errors = [];
    if (!schema || !schema.$defs || !schemaKeywordsSupported(schema)) {
      errors.push({ path: 'report-schema.js', message: 'The schema is missing or holds a keyword the template does not support.' });
    } else if (collected.failures.length) {
      // collect.js could not decode an agent file: not one base64 string of UTF-8 JSON.
      collected.failures.forEach((failure) => errors.push({
        path: failure.kind === 'text' ? 'report-text.js' : 'code-notes.js',
        message: 'This file is not one base64 text of UTF-8 JSON made by the wrap command.',
      }));
    } else if (!textEntry || SUPPORTED_TEXT_VERSIONS.indexOf(textEntry.schema_version) < 0) {
      errors.push({ path: 'report-text.js', message: 'The text is missing or has an unsupported version.' });
    } else if ((mode === 'analyze') !== (textEntry.schema_version === 'analysis@1')) {
      errors.push({ path: 'report-text.js', message: 'The text does not match the mode of the data.' });
    } else {
      validate(schema.$defs[mode === 'analyze' ? 'analysis' : 'decision'], schema, textEntry, '', errors);
      if (collected.codeNotes.length > 1) errors.push({ path: 'code-notes.js', message: 'More than one code notes file was loaded.' });
      if (notesEntry) validate(schema.$defs.code_findings, schema, notesEntry, 'code_notes', errors);
    }
    if (errors.length) {
      errors.forEach((error) => record('fail', 'SCHEMA', error.path, error.message));
      showWarningPage(STRINGS.pageSchema);
      renderPartC({ candidates }, null);
      writeChecks();
      return;
    }
    record('pass', 'SCHEMA', '', 'The text has the expected shape.');

    const { index, figures } = buildIndex(candidates);
    const ctx = { mode, candidates, text: textEntry, notes: notesEntry, index, figures, chapterHeads: {} };
    const result = runTextChecks(ctx);
    ctx.blocked = result.blocked;
    ctx.previousByLetter = matchPrevious(state);

    let status = mode === 'analyze' ? first.status : candidates.every((c) => c.data.status === 'hypothesis') ? 'hypothesis' : 'ready';
    if (result.status === 'insufficient') status = 'insufficient';
    else {
      const rec = mode === 'analyze' ? `options[${textEntry.recommended}]` : 'why';
      const key = Object.keys(result.blocked).find((path) => path === 'problem' || path.indexOf(rec) === 0 || path === 'options' || /^candidates\[\d\]\.problem$/.test(path));
      if (key) status = 'needs_review';
    }
    ctx.status = status;
    $('continuum-checks').dataset.status = statusAttribute(mode, status, first);

    const r = makeRenderer(ctx);
    if (mode === 'analyze') renderPartAAnalyze(ctx, r);
    else renderPartADecide(ctx, r);
    renderPartB(ctx, r);
    renderPartC(ctx, r);
    renderDecides(ctx);
    // Each chapter carries the labels of its sections.
    chapterTags(ctx.chapterHeads.a, $('part-a'));
    chapterTags(ctx.chapterHeads.b, $('part-b'));
    chapterTags(ctx.chapterHeads.c, $('part-c'));
    writeChecks();
    twoPagesCheck(ctx);
  }

  // Decide-only strings, kept next to STRINGS' other entries for the copy lint.
  Object.assign(STRINGS, {
    decideNow: 'Build {l} now.',
    decideNone: 'Nothing to build yet. Collect evidence first.',
    orderPrefix: 'Order',
    orderThen: 'then',
    sideCols: 'Compared on',
    sideRows: {
      problem: 'Problem', curve: 'Curve verdict', recent: 'added recently', companies: 'Companies with existing solutions',
      sessions: 'Customer sessions', goals: 'Cites your vision or goals',
    },
    candidateFor: 'For',
    candidateAgainst: 'Against',
    yes: 'Yes',
    no: 'No',
  });

  try {
    main();
  } catch (error) {
    record('fail', 'RENDER_ERROR', '', 'The page could not be built from the data.');
    // A page that could not be built confirms no status.
    $('continuum-checks').removeAttribute('data-status');
    showWarningPage(STRINGS.pageSchema);
    writeChecks();
  }
})();
