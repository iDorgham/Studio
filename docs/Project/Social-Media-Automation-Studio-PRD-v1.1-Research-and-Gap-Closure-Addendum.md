# Social Media Automation Studio — PRD Gap-Closure Addendum

**Version:** Draft addendum to PRD v1.0  
**Language:** English first, followed by Arabic  
**Purpose:** Consolidate proposed resolutions and requirements discussed for the PRD. This addendum does not modify or supersede the original PRD until reviewed and approved by the owner.

---

# English

## 1. Research before social media planning

### Purpose
Before creating a new social media plan or materially revising one, the Studio prepares a client-specific research brief. Research informs the operator's decisions; it does not automatically create approved content or authorize publication.

### Workflow
1. The operator selects the client, planning period, target audience, market/location, and relevant channels.
2. The Studio gathers available evidence relevant to the client and period, including:
   - Market and hospitality developments.
   - Seasonal moments, local occasions, and relevant events.
   - Current content and platform trends relevant to selected channels.
   - Public competitor activity when the account and market relevance can be established.
   - The client's own performance, only from verified records or reviewed imports.
3. The Studio presents a research brief that separates observed evidence, interpretation, and suggested opportunities.
4. The operator accepts, rejects, or requests more research for each insight.
5. The Studio may use only accepted insights when drafting the plan and links each used insight to its evidence.

### Required research-brief fields
Each finding must include, where available:
- Finding and category: market trend, seasonal/local occasion, competitor observation, or client performance.
- Source name and URL or other traceable reference.
- Publication/observation date and research date.
- Relevant geography, audience, channel, and time period.
- What the source actually reports or measures.
- Evidence state: corroborated, mixed/conflicting, unclear, or possibly outdated.
- Confidence level (high/medium/low) and a short rationale; do not present confidence as a statistical probability unless calculated as one.
- Client-specific relevance, caveats, and suggested action or test.
- Operator decision: accepted, rejected, or more research requested.

### Research safeguards
- Show sources and dates; distinguish observed facts from interpretation, estimates, assumptions, and AI-generated suggestions.
- Do not invent events, offers, menu details, venue facts, testimonials, or competitor performance.
- Public posts establish that content was posted; they do not establish reach, engagement quality, sales, audience preference, or business effectiveness.
- Do not use private account data unless supplied and reviewed for that purpose, or accessed through a separately authorized connection.
- Keep research and client data scoped to the selected client. Never use one client's confidential material in another client's research or plan.
- Research may suggest content but cannot approve copy, spend money, generate paid media, connect accounts, schedule, or publish.
- If evidence is unavailable, stale, inaccessible, paywalled, or unverifiable, state that clearly. The operator may proceed with a limited-evidence brief labelled accordingly or pause planning.
- Initial proposed scope for the first hospitality clients: Hurghada, Egypt; Instagram and Facebook; approximately the prior 30 days plus relevant seasonal context. These are proposed defaults, not verified requirements, and must be configurable.

## 2. Conflicting trends and ambiguous competitor evidence

### Conflicting or uncertain research
- Do not force consensus. Present credible conflicting sources separately and cite each one.
- Compare dates, geography, audience, channel, and measurement before treating two findings as contradictory. Local and global signals are not direct contradictions unless they concern comparable contexts.
- Prefer recent, relevant primary sources and verified client data over older commentary or unsupported summaries. Explain the reason for weighting a source; do not silently discard other evidence.
- Keep observation, interpretation, and uncertainty distinct. Do not turn disagreement into a definitive claim.
- For unresolved conflicts, offer a clearly labelled, low-risk test or alternative. Leave the decision to the operator. Do not recommend a costly, sensitive, or hard-to-reverse action on unresolved evidence alone.

### Ambiguous competitor data
- If account ownership, location, brand identity, or relevance to the client's market is uncertain, label the account **Unverified** and exclude it from definitive comparisons and rankings.
- Do not compare or rank metrics when platform, date range, format, audience scope, or metric definitions differ or are unknown.
- Mark missing and estimated values explicitly. Never replace missing data with zero or present inferred/AI-generated values as fact.
- Do not infer competitor performance from posting activity, likes, or visible public metrics alone.
- Competitor content may be cited as an idea/reference, not proof of effectiveness or a reason to copy it.
- Let the operator include with caveat, use only as an unverified reference, request more research, or exclude a finding. Record the decision and do not reintroduce excluded items without a new review.

## 3. Initial release scope and technical boundaries

### Proposed P0 outcome
P0 proves one end-to-end, private, synthetic-data workflow:

**Select client → review sourced research → accept/reject insights → draft and revise one week of content → review a missing-asset blocker → approve an exact revision for export → inspect a per-channel preview and a receipt clearly marked SIMULATED.**

Repeat the workflow for the second client to prove isolation. P0 does not include live account connections, real publication, paid media generation, broad reporting, team management, or deployment.

Acceptance tests for later capabilities remain assigned to their relevant release packages; their presence in the master PRD does not make them P0 requirements. The owner should explicitly map each acceptance criterion to P0, P1, P2, or P3 before implementation begins.

### Workspace and start gate
Before implementation, identify the approved workspace/repository, baseline revision, and file/scope boundary. If these are unknown or conflict with project instructions, stop and request a decision. Do not create a repository, modify another project, deploy, or use real client data by default.

### Technical baseline proposal
- First inspect and reuse any approved existing architecture.
- For P0, use private local execution, synthetic fixtures, and deterministic adapters; do not require a hosted database, cloud storage, provider account, paid service, or live integration.
- Preserve state across application/worker restart, or document a repeatable fixture reset if the P0 runtime is intentionally disposable.
- Decide on production database, private object storage, backup/restore, and durable workers before P1 uses production data or runs unattended.
- Keep external integrations independently gated. Export must remain available when a connection is absent or expired.

### Research-source access
Before implementing automated collection, identify the initial source categories, access method, permitted use, and known limits. Do not assume that public visibility means reliable collection or permission to access private data. Define behavior for unavailable, stale, paywalled, or unverifiable sources. Private account data and live connections are excluded from the first research flow unless separately authorized.

## 4. Success measurement

Record a baseline using the existing spreadsheet workflow before assessing time savings. For comparable cases, capture:
- Minutes from starting a brief to ready-for-review.
- Minutes from review-ready to decision.
- Time waiting for assets and approvals, separately.
- Number of rework rounds.
- Share of briefs completed without follow-up clarification.
- Number of cases measured and coverage limitations.

Compare the same or demonstrably comparable cases in the Studio. Do not claim a productivity improvement until measured. A proposed target such as a 20% reduction in median brief-preparation time is a hypothesis for owner review, not an agreed requirement or guaranteed outcome. Safety gates remain zero cross-client leakage, zero duplicate external attempts while a prior submission is unresolved, and zero unapproved external side effects.

## 5. English/Arabic experience

For any release claiming bilingual support, specify which fields and views support both languages and who reviews Arabic content. Test:
- Arabic right-to-left layout and English left-to-right layout.
- Mixed Arabic/English text, punctuation, numerals, dates, and platform previews.
- Content editing, revision comparison, approval, and export in both languages.
- Keyboard navigation, visible focus, readable contrast, and handset-sized layout.

P0 bilingual support is proposed for the core review-and-export flow; confirm this scope before treating it as a release gate.

## 6. Acceptance criteria — internal audit checklist

### Research before planning
- [ ] Every new or materially revised plan links to a research brief, or records that research was unavailable.
- [ ] Each insight used in the plan links to a source or is explicitly labelled as an assumption.
- [ ] The operator can accept, reject, or request more research for each insight before plan use.
- [ ] Source and relevant dates are visible for every finding.
- [ ] Research does not authorize publishing, scheduling, spending, or another external action.

### Conflicts and competitor data
- [ ] Conflicting sources are separately visible with dates, scope, evidence state, confidence, and uncertainty rationale.
- [ ] Unverified competitor identities and incomparable metrics are flagged and excluded from definitive rankings.
- [ ] The operator can proceed with a labelled hypothesis, request more research, or exclude the finding.
- [ ] No unresolved or ambiguous finding is presented as a confirmed fact in the plan.

### P0 scope and safety
- [ ] P0 criteria are explicitly separated from P1/P2/P3 criteria.
- [ ] The end-to-end P0 workflow completes with synthetic fixtures for each client.
- [ ] Simulated previews/receipts are unmistakably labelled and no live provider traffic occurs.
- [ ] Out-of-scope client data cannot be read, edited, searched, or exported.
- [ ] Approved revisions remain versioned; material changes require review.
- [ ] Arabic/English and RTL behavior are tested if bilingual support is claimed for P0.

## 7. Practical report examples

### Unverified competitor account

> **Account:** @marina_example  
> **Status:** Unverified competitor  
> **Observed:** Public profile posts restaurant content and mentions “Hurghada.”  
> **Uncertain:** Business ownership and location could not be independently confirmed; no reliable link to the client's local market was found.  
> **Treatment:** Excluded from competitor rankings and performance comparisons. It may be reviewed only as an unverified content reference.  
> **Next step:** Confirm the business identity or exclude the account.

### Mixed research state

> **Finding:** Short-form food videos may be worth testing in the next planning period.  
> **Evidence state:** Mixed  
> **Evidence:** Two recent hospitality sources report increased use of short-form video; one local source shows limited posting activity. No verified performance data for this client or the named local competitors is available.  
> **Confidence:** Medium-low; signals are recent but not specific to this client's audience.  
> **Treatment:** Hypothesis, not a confirmed trend or performance claim.  
> **Suggested test:** Try one short-form video alongside the usual format and compare results for the same client account and a consistent measurement period.

## 8. Reviewer assessment template

**Review details**
- Reviewer:
- Review date:
- Competitor account/source:
- Platform:
- Intended client and market:
- Data/observation period:

**Identity and relevance**
- [ ] Account owner/business verified
- [ ] Location and relevance to client market verified
- [ ] If not verified, labelled **Unverified** and excluded from definitive comparisons
- Evidence:
- Uncertainty or missing information:

**Data quality and comparability**
- [ ] Source and publication/observation date recorded
- [ ] Metric definitions and time period clear
- [ ] Platform, format, audience scope, and market comparable
- [ ] Missing/estimated values explicitly labelled
- [ ] Public activity not treated as proof of reach, sales, or effectiveness

**Research state** (select one)
- [ ] Corroborated
- [ ] Mixed/conflicting
- [ ] Unclear
- [ ] Possibly outdated

**Confidence:** High / Medium / Low  
**Reason and caveats:**  
**Recommended treatment:** Include as verified evidence / Include with caveat / Use only as unverified reference / Exclude / Request more research  
**Reviewer note/next action:**  
**Operator decision to use in plan:** Yes / No / Pending

## 9. Short team email

**Subject: Applying the competitor research review checklist**

Hi team,

Please use the new checklist whenever competitor data is added to a research brief or social media plan. Verify the account’s relevance to the client’s market, then check that the source, date, and metrics are clear and comparable.

If the account or evidence is uncertain, label it plainly, explain what is missing, and keep it out of definitive rankings or performance claims. When sources conflict, show the evidence separately and mark the finding as mixed rather than forcing a single conclusion. Treat competitor posts as possible content references, not proof of results.

Reviewers should recommend whether to include, caveat, exclude, or research a finding further. The operator decides whether an insight may inform the plan. Research never authorizes publishing, scheduling, or spending.

Thanks,  
[Name]

---

# العربية

## 1. البحث قبل إعداد خطة التواصل الاجتماعي

### الهدف
قبل إنشاء خطة جديدة لوسائل التواصل الاجتماعي أو تعديلها جوهريًا، يُعدّ الاستوديو موجزًا بحثيًا خاصًا بالعميل. يساعد البحث المستخدم على اتخاذ القرار، لكنه لا ينشئ محتوى معتمدًا تلقائيًا ولا يمنح صلاحية النشر.

### سير العمل
1. يختار المستخدم العميل وفترة التخطيط والجمهور المستهدف والسوق/الموقع والقنوات المعنية.
2. يجمع الاستوديو الأدلة المتاحة والمرتبطة بالعميل والفترة، ومنها:
   - مستجدات السوق وقطاع الضيافة.
   - المواسم والمناسبات المحلية والفعاليات ذات الصلة.
   - اتجاهات المحتوى والمنصات الحالية المرتبطة بالقنوات المختارة.
   - نشاط المنافسين العام عندما يمكن التحقق من الحساب وصلته بالسوق.
   - أداء العميل نفسه، اعتمادًا على سجلات موثقة أو بيانات مستوردة تمت مراجعتها فقط.
3. يعرض الاستوديو موجزًا يفصل بين الأدلة المرصودة وتفسيرها والفرص المقترحة.
4. يقبل المستخدم كل معلومة أو يرفضها أو يطلب بحثًا إضافيًا بشأنها.
5. لا يستخدم الاستوديو في إعداد مسودة الخطة إلا المعلومات التي قبلها المستخدم، ويربط كل معلومة مستخدمة بدليلها.

### الحقول المطلوبة في الموجز البحثي
تتضمن كل نتيجة، متى توفرت:
- النتيجة وتصنيفها: اتجاه سوق، مناسبة موسمية/محلية، ملاحظة عن منافس، أو أداء العميل.
- اسم المصدر ورابطه أو مرجع آخر قابل للتتبع.
- تاريخ النشر/الرصد وتاريخ إجراء البحث.
- الموقع والجمهور والقناة والفترة ذات الصلة.
- ما يذكره المصدر أو يقيسه فعليًا.
- حالة الدليل: مدعوم من مصادر متعددة، مختلط/متضارب، غير واضح، أو قد يكون قديمًا.
- مستوى الثقة (مرتفع/متوسط/منخفض) وسبب مختصر؛ ولا يُعرض كمقدار احتمالي إحصائي إلا إذا حُسب كذلك.
- صلته بالعميل والتحفظات والإجراء أو الاختبار المقترح.
- قرار المستخدم: قبول، رفض، أو طلب بحث إضافي.

### ضوابط البحث
- تُعرض المصادر والتواريخ، مع فصل الحقائق المرصودة عن التفسير والتقديرات والافتراضات والاقتراحات المولّدة بالذكاء الاصطناعي.
- لا تُختلق مناسبات أو عروض أو تفاصيل قائمة الطعام أو حقائق المكان أو شهادات العملاء أو نتائج المنافسين.
- تثبت المنشورات العامة أن المحتوى نُشر؛ لكنها لا تثبت الوصول أو جودة التفاعل أو المبيعات أو تفضيلات الجمهور أو الفاعلية التجارية.
- لا تُستخدم بيانات الحسابات الخاصة إلا إذا قدمها المستخدم وراجعها لهذا الغرض، أو أُتيح الوصول إليها عبر ربط معتمد بشكل منفصل.
- تُحصر الأبحاث والبيانات ضمن نطاق العميل المحدد. ولا تُستخدم معلومات عميل سرية في بحث عميل آخر أو خطته.
- يجوز للبحث اقتراح محتوى، لكنه لا يعتمد النص ولا ينفق المال ولا يطلب توليد وسائط مدفوعة ولا يربط الحسابات أو يجدول أو ينشر.
- إذا كان الدليل غير متاح أو قديمًا أو مدفوعًا أو متعذر التحقق، يوضح ذلك. ويمكن للمستخدم المتابعة بموجز محدود الأدلة وموسوم بوضوح، أو إيقاف التخطيط.
- النطاق الأولي المقترح لعملاء الضيافة: الغردقة، مصر؛ إنستغرام وفيسبوك؛ نحو آخر 30 يومًا مع السياق الموسمي للفترة القادمة. هذه إعدادات مقترحة وليست متطلبات مثبتة، ويجب أن تكون قابلة للتعديل.

## 2. تضارب الاتجاهات وغموض أدلة المنافسين

### البحث المتضارب أو غير المؤكد
- لا تفرض توافقًا غير موجود. اعرض المصادر الموثوقة المتضاربة كلًّا على حدة واستشهد بها.
- قارن التاريخ والموقع والجمهور والقناة وطريقة القياس قبل وصف نتيجتين بأنهما متناقضتان. لا تعد الإشارة المحلية والعالمية متعارضتين مباشرة ما لم تتعلقا بسياقين قابلين للمقارنة.
- تُفضّل المصادر الأولية الحديثة والملائمة وبيانات العميل الموثقة على التعليقات الأقدم أو الملخصات غير المسندة. اشرح سبب ترجيح مصدر، ولا تستبعد الأدلة الأخرى بصمت.
- افصل الملاحظة عن التفسير وعن عدم اليقين. لا تحوّل الاختلاف إلى ادعاء قاطع.
- عند تعذر حسم التضارب، اقترح اختبارًا محدود المخاطر أو بديلًا موسومًا بأنه فرضية، واترك القرار للمستخدم. لا توصِ بإجراء مكلف أو حساس أو صعب التراجع اعتمادًا على دليل غير محسوم وحده.

### بيانات المنافسين الغامضة
- إذا لم تتأكد ملكية الحساب أو الموقع أو الهوية التجارية أو صلته بسوق العميل، فوسمه **غير متحقق منه** واستبعده من المقارنات والتصنيفات الحاسمة.
- لا تقارن المقاييس أو ترتب المنافسين إذا اختلفت المنصة أو الفترة أو صيغة المحتوى أو نطاق الجمهور أو تعريف المقياس، أو كانت مجهولة.
- وسم القيم المفقودة والمقدّرة بوضوح. لا تستبدل المفقود بصفر ولا تعرض القيم المستنتجة أو المولدة آليًا كحقائق.
- لا تستنتج أداء المنافس من نشاط النشر أو الإعجابات أو المقاييس العامة الظاهرة وحدها.
- يمكن الاستشهاد بمحتوى المنافس كمصدر فكرة أو مرجع، لا كدليل على الفاعلية أو سبب كافٍ لتقليده.
- أتح للمستخدم إدراج النتيجة مع تحفظ أو استخدامها كمرجع غير متحقق منه فقط أو طلب بحث إضافي أو استبعادها. سجّل القرار ولا تعِد النتيجة المستبعدة دون مراجعة جديدة.

## 3. نطاق الإصدار الأول والحدود التقنية

### النتيجة المقترحة لـP0
يثبت P0 مسارًا خاصًا ومتكاملًا واحدًا باستخدام بيانات اصطناعية:

**اختيار العميل ← مراجعة بحث موثق المصادر ← قبول النتائج أو رفضها ← إعداد وتعديل محتوى أسبوع ← مراجعة عائق أصل مفقود ← اعتماد نسخة محددة للتصدير ← معاينة قناة وإيصال موسوم بوضوح بأنه محاكاة.**

يُعاد المسار للعميل الثاني لإثبات العزل. لا يشمل P0 ربط حسابات فعلية أو نشرًا حقيقيًا أو توليد وسائط مدفوعًا أو تقارير موسعة أو إدارة الفريق أو النشر التشغيلي.

تُسند اختبارات الميزات اللاحقة إلى الحزم المناسبة؛ ووجودها في قائمة المعايير العامة لا يجعلها من متطلبات P0. ينبغي للمالك ربط كل معيار قبول بـP0 أو P1 أو P2 أو P3 صراحةً قبل بدء التنفيذ.

### بوابة مساحة العمل والبدء
قبل التنفيذ، يجب تحديد مساحة العمل/المستودع المعتمد والنسخة الأساسية وحدود الملفات والنطاق. إذا كانت هذه المعلومات مجهولة أو متعارضة مع تعليمات المشروع، يتوقف العمل ويُطلب القرار. لا يُنشأ مستودع ولا يُعدّل مشروع آخر ولا يتم النشر أو استخدام بيانات عملاء حقيقية بشكل افتراضي.

### مقترح الحد الأدنى التقني
- فحص البنية المعتمدة القائمة وإعادة استخدامها أولًا.
- استخدام تشغيل محلي خاص وبيانات اصطناعية ومحولات حتمية في P0؛ دون اشتراط قاعدة مستضافة أو تخزين سحابي أو حساب مزود أو خدمة مدفوعة أو تكامل فعلي.
- الحفاظ على الحالة بعد إعادة تشغيل التطبيق/العامل، أو توثيق إعادة ضبط قابلة للتكرار للبيانات التجريبية إن كان تشغيل P0 مؤقتًا عمدًا.
- حسم قاعدة الإنتاج والتخزين الخاص والنسخ الاحتياطي والاستعادة والمهام الدائمة قبل استخدام بيانات إنتاجية في P1 أو التشغيل دون إشراف.
- إبقاء التكاملات الخارجية مستقلة الموافقات، مع استمرار التصدير عند غياب الاتصال أو انتهاء صلاحيته.

### الوصول إلى مصادر البحث
قبل تنفيذ الجمع الآلي، تُحدد فئات المصادر الأولية وطريقة الوصول والاستخدام المسموح والقيود المعروفة. لا يعني ظهور المعلومة للعامة أن جمعها موثوق أو أن الوصول إلى البيانات الخاصة مسموح. يجب تحديد السلوك عند تعذر المصدر أو قدمه أو كونه مدفوعًا أو غير قابل للتحقق. تُستبعد بيانات الحسابات الخاصة والروابط الحية من البحث الأولي إلا بموافقة منفصلة.

## 4. قياس النجاح

يُسجّل خط الأساس باستخدام طريقة العمل الحالية وجداول البيانات قبل تقييم توفير الوقت. ولكل حالة قابلة للمقارنة، تُسجّل:
- الدقائق من بدء إعداد الموجز حتى جاهزيته للمراجعة.
- الدقائق من جاهزية المراجعة حتى اتخاذ القرار.
- مدة انتظار المواد ومدة انتظار الموافقات كلٌّ على حدة.
- عدد جولات إعادة العمل.
- نسبة الموجزات المنجزة دون استفسارات إضافية.
- عدد الحالات التي قيسَت وحدود التغطية.

تُقارن الحالات نفسها أو حالات متقاربة بوضوح باستخدام الاستوديو. لا يُدّعى تحسن الإنتاجية قبل القياس. هدف مثل خفض وسيط وقت إعداد الموجز بنسبة 20% هو فرضية للمراجعة، وليس متطلبًا معتمدًا أو نتيجة مضمونة. تبقى بوابات السلامة: صفر تسرب بين العملاء، وصفر محاولات خارجية مكررة قبل حسم المحاولة السابقة، وصفر آثار خارجية غير معتمدة.

## 5. تجربة الإنجليزية والعربية

عند الادعاء بدعم اللغتين، تُحدد الحقول والشاشات التي تدعم كل لغة ومن يراجع النص العربي. ويُختبر:
- تخطيط العربية من اليمين إلى اليسار والإنجليزية من اليسار إلى اليمين.
- النص المختلط بالعربية والإنجليزية وعلامات الترقيم والأرقام والتواريخ ومعاينات المنصات.
- تحرير المحتوى ومقارنة النسخ والاعتماد والتصدير باللغتين.
- التنقل بلوحة المفاتيح ووضوح مؤشر التركيز والتباين المقروء والتخطيط على شاشة الهاتف.

يُقترح دعم اللغتين في مسار المراجعة والتصدير الأساسي ضمن P0؛ ويجب تأكيد هذا النطاق قبل جعله شرط إطلاق.

## 6. معايير القبول — قائمة تدقيق داخلي

### البحث قبل التخطيط
- [ ] ترتبط كل خطة جديدة أو معدلة جوهريًا بموجز بحثي أو يُسجل تعذر البحث.
- [ ] ترتبط كل معلومة مستخدمة في الخطة بمصدر، أو تُوسم صراحةً بأنها افتراض.
- [ ] يستطيع المستخدم قبول كل نتيجة أو رفضها أو طلب بحث إضافي قبل استخدامها في الخطة.
- [ ] تظهر المصادر والتواريخ ذات الصلة لكل نتيجة.
- [ ] لا يمنح البحث إذنًا بالنشر أو الجدولة أو الإنفاق أو أي إجراء خارجي.

### التضارب وبيانات المنافسين
- [ ] تظهر المصادر المتضاربة منفصلةً مع التواريخ والنطاق وحالة الدليل والثقة وسبب عدم اليقين.
- [ ] تُوسم هويات المنافسين غير المتحقق منها والمقاييس غير القابلة للمقارنة وتُستبعد من التصنيفات الحاسمة.
- [ ] يستطيع المستخدم المتابعة بفرضية موسومة أو طلب بحث إضافي أو استبعاد النتيجة.
- [ ] لا تُعرض نتيجة غير محسومة أو غامضة في الخطة كحقيقة مؤكدة.

### نطاق P0 والسلامة
- [ ] فُصلت معايير P0 صراحةً عن معايير P1/P2/P3.
- [ ] يكتمل مسار P0 باستخدام بيانات اصطناعية لكل عميل.
- [ ] توسم المعاينات والإيصالات المحاكية بوضوح ولا تُرسل حركة مرور إلى مزود فعلي.
- [ ] يتعذر على المستخدم الوصول إلى بيانات العميل خارج نطاق صلاحياته أو البحث فيها أو تعديلها أو تصديرها.
- [ ] تُحفظ النسخ المعتمدة بإصدارات، وتخضع التغييرات الجوهرية للمراجعة.
- [ ] يُختبر سلوك العربية والإنجليزية وRTL إذا كان دعم اللغتين ضمن P0.

## 7. أمثلة عملية للتقرير

### حساب منافس غير متحقق منه

> **الحساب:** @marina_example  
> **الحالة:** منافس غير متحقق منه  
> **ما رُصد:** ينشر الملف العام محتوى عن المطاعم ويذكر «الغردقة».  
> **ما لم يتأكد:** لم يتسنَّ تأكيد ملكية النشاط وموقعه بشكل مستقل، ولم يُعثر على رابط موثوق بسوق العميل المحلي.  
> **طريقة التعامل:** يُستبعد من تصنيفات المنافسين ومقارنات الأداء، ولا يُستخدم إلا كمرجع محتوى غير متحقق منه.  
> **الخطوة التالية:** تأكيد هوية النشاط أو استبعاد الحساب.

### حالة بحثية مختلطة

> **النتيجة:** قد تستحق مقاطع الطعام القصيرة الاختبار في فترة التخطيط القادمة.  
> **حالة الدليل:** مختلط  
> **الأدلة:** يشير مصدران حديثان في قطاع الضيافة إلى زيادة استخدام الفيديو القصير؛ بينما يُظهر مصدر محلي نشاطًا محدودًا في النشر. لا تتوفر بيانات أداء موثقة لهذا العميل أو للمنافسين المحليين المذكورين.  
> **الثقة:** متوسطة إلى منخفضة؛ المؤشرات حديثة لكنها لا تخص جمهور هذا العميل تحديدًا.  
> **طريقة التعامل:** فرضية للاختبار، وليست اتجاهًا مؤكدًا أو ادعاءً عن الأداء.  
> **الاختبار المقترح:** تجربة مقطع قصير واحد إلى جانب الصيغة المعتادة، ثم مقارنة النتائج للحساب نفسه وخلال فترة قياس موحدة.

## 8. نموذج تقييم المراجع

**معلومات المراجعة**
- المراجع:
- تاريخ المراجعة:
- حساب المنافس/المصدر:
- المنصة:
- العميل والسوق المقصودان:
- فترة البيانات/الرصد:

**الهوية والصلة**
- [ ] تم التحقق من مالك الحساب/النشاط التجاري
- [ ] تم التحقق من الموقع وصلته بسوق العميل
- [ ] إذا لم يتم التحقق، وُسم بأنه **غير متحقق منه** واستُبعد من المقارنات الحاسمة
- الأدلة:
- أوجه عدم اليقين أو المعلومات الناقصة:

**جودة البيانات وقابليتها للمقارنة**
- [ ] تم تسجيل المصدر وتاريخ النشر/الرصد
- [ ] تعريف المقياس والفترة الزمنية واضحان
- [ ] المنصة والصيغة ونطاق الجمهور والسوق قابلة للمقارنة
- [ ] القيم المفقودة/المقدرة موسومة صراحةً
- [ ] لا يُعامل النشاط العام كدليل على الوصول أو المبيعات أو الفاعلية

**حالة البحث** (اختر واحدة)
- [ ] مدعوم من مصادر متعددة
- [ ] مختلط/متضارب
- [ ] غير واضح
- [ ] قد يكون قديمًا

**مستوى الثقة:** مرتفع / متوسط / منخفض  
**السبب والتحفظات:**  
**طريقة التعامل الموصى بها:** إدراج كدليل موثق / إدراج مع تحفظ / استخدام كمرجع غير متحقق منه فقط / استبعاد / طلب بحث إضافي  
**ملاحظة المراجع/الإجراء التالي:**  
**قرار المستخدم لاستخدامه في الخطة:** نعم / لا / قيد الانتظار

## 9. بريد قصير للفريق

**الموضوع: تطبيق قائمة مراجعة أبحاث المنافسين**

مرحبًا فريق العمل،

يرجى استخدام قائمة المراجعة الجديدة عند إضافة بيانات المنافسين إلى موجز بحثي أو خطة محتوى. تحققوا من صلة الحساب بسوق العميل، ثم راجعوا وضوح المصدر والتاريخ والمقاييس وقابليتها للمقارنة.

إذا كانت هوية الحساب أو الأدلة غير مؤكدة، فاذكروا ذلك بوضوح وحددوا المعلومات الناقصة، وأبعدوا النتيجة عن التصنيفات الحاسمة وادعاءات الأداء. وعند تضارب المصادر، اعرضوا الأدلة كلًّا على حدة وصنفوا النتيجة بأنها مختلطة بدل فرض استنتاج واحد. تعاملوا مع منشورات المنافسين كمرجع محتمل للأفكار، لا كدليل على النتائج.

على المراجعين التوصية بإدراج النتيجة أو التحفظ عليها أو استبعادها أو طلب بحث إضافي. ويقرر المستخدم ما إذا كانت المعلومة ستؤثر في الخطة. لا يمنح البحث إذنًا بالنشر أو الجدولة أو الإنفاق.

شكرًا،  
[الاسم]

---

## Review status / حالة المراجعة

This addendum consolidates proposed fixes discussed in the task. It is a draft for owner review, not evidence that the requirements have been approved, implemented, or tested. Confirm the proposed P0 bilingual scope, research defaults, success targets, workspace/repository, and release mapping before treating them as binding requirements.

يجمع هذا الملحق الحلول المقترحة التي نوقشت في المهمة. وهو مسودة لمراجعة المالك، وليس دليلًا على اعتماد المتطلبات أو تنفيذها أو اختبارها. يجب تأكيد نطاق دعم اللغتين في P0، وإعدادات البحث الأولية، وأهداف النجاح، ومساحة العمل/المستودع، وتوزيع معايير القبول على الإصدارات قبل اعتبارها متطلبات ملزمة.
