export type AppLanguage = 'ar' | 'en';

export interface TranslationCatalog {
  common: {
    brand: string;
    cancel: string;
    save: string;
    saveChanges: string;
    saving: string;
    delete: string;
    rename: string;
    edit: string;
    close: string;
    dismiss: string;
    copy: string;
    copied: string;
    retry: string;
    refresh: string;
    search: string;
    add: string;
    create: string;
    loading: string;
    ready: string;
    offline: string;
    active: string;
    select: string;
    standby: string;
    enabled: string;
    disabled: string;
    stop: string;
    start: string;
    restart: string;
    open: string;
    back: string;
    forward: string;
  };
  nav: {
    workspace: string;
    studio: string;
    models: string;
    memory: string;
    tools: string;
    activity: string;
    newChat: string;
    openSidebar: string;
    collapseSidebar: string;
    ollamaReady: string;
    cloudPreview: string;
    checkingOllama: string;
    agentLinked: string;
    agentOffline: string;
    retryOllamaTitle: string;
    localAgentStatusTitle: string;
    toggleActivityTitle: string;
    toggleStudioTitle: string;
  };
  sidebar: {
    newChat: string;
    filterChats: string;
    clearFilter: string;
    deepSearch: string;
    savedChats: string;
    projects: string;
    manage: string;
    allWorkspaces: string;
    noSavedChats: string;
    noChatsYet: string;
    deleteChatConfirm: string;
    saveChat: string;
    removeSaved: string;
    settings: string;
    userProfileName: string;
    userWorkspaceLabel: string;
    dateToday: string;
    dateYesterday: string;
    dateLast7Days: string;
    dateOlder: string;
  };
  home: {
    badgeLeft: string;
    badgeRight: string;
    heroPrefix: string;
    heroAccent1: string;
    heroMid: string;
    heroAccent2: string;
    heroDesc: string;
    activeProject: string;
    modelsTitle: string;
    modelsConnected: string;
    modelsCloudPreview: string;
    modelsChecking: string;
    retryConnection: string;
    checking: string;
    configure: string;
    cloudBannerTitle: string;
    cloudBannerDesc: string;
    autoRoutingTitle: string;
    autoRoutingDesc: string;
    secAnalystRole: string;
    qwenCoderRole: string;
    detectedModels: string;
    platformTitle: string;
    platformDesc: string;
    capRoutingTitle: string;
    capRoutingDesc: string;
    capToolsTitle: string;
    capToolsDesc: string;
    capMemoryTitle: string;
    capMemoryDesc: string;
    capProjectsTitle: string;
    capProjectsDesc: string;
    footerEngine: string;
    startChat: string;
    projects: string;
    settings: string;
    suggestions: Array<{
      id: string;
      label: string;
      prompt: string;
      mode: 'auto' | 'general' | 'coding';
      agentMode: boolean;
      sendImmediately?: boolean;
    }>;
  };
  composer: {
    placeholder: string;
    listeningPlaceholder: string;
    attach: string;
    extracting: string;
    attachTitle: string;
    autoRouting: string;
    autoDetail: string;
    generalDetail: string;
    codingDetail: string;
    notPulled: string;
    detectedLocalModels: string;
    agent: string;
    agentTitle: string;
    voiceStart: string;
    voiceStop: string;
    voiceUnavailable: string;
    stopGenerating: string;
    sendTitle: string;
    footerNote: string;
  };
  messages: {
    editAndResend: string;
    saveAndResend: string;
    copyMessage: string;
    regenerate: string;
    continue: string;
    readAloud: string;
    stopAudio: string;
    thinking: string;
    preparing: string;
    noResponse: string;
    cloudPreviewTitle: string;
    cloudPreviewDesc: string;
    diagnosticTitle: string;
    diagnosticFallback: string;
    modelSettings: string;
    reason: string;
    input: string;
    errorLabel: string;
    captured: string;
    stopProcess: string;
    retryTool: string;
    retrying: string;
    toolStatus: {
      completed: string;
      failed: string;
      denied: string;
      running: string;
      pending_approval: string;
    };
  };
  banners: {
    cloudPreviewBar: string;
  };
  activity: {
    title: string;
    closeTitle: string;
    modelRuntime: string;
    environment: string;
    envCloud: string;
    envTauri: string;
    envLocal: string;
    ollama: string;
    connected: string;
    unavailablePreview: string;
    disconnected: string;
    activeModel: string;
    agentMode: string;
    enabledMode: string;
    standardChat: string;
    localAgentTitle: string;
    check: string;
    status: string;
    pairInstructions: string;
    pairBtn: string;
    startAndPair: string;
    host: string;
    stopService: string;
    disconnect: string;
    agentPermissions: string;
    permittedWorkspaces: string;
    workspacePlaceholder: string;
    addWorkspaceTitle: string;
    removeWorkspaceTitle: string;
    localProcesses: string;
    logs: string;
    hideLogs: string;
    noOutputYet: string;
    currentTask: string;
    taskEmptyAgent: string;
    taskEmptyStandard: string;
    runningTool: string;
    recentActions: string;
    noToolsYet: string;
    permissions: {
      readOnly: { label: string; desc: string };
      fileEditing: { label: string; desc: string };
      terminalExecution: { label: string; desc: string };
      browserControl: { label: string; desc: string };
      applicationControl: { label: string; desc: string };
    };
  };
  approval: {
    title: string;
    operationSuffix: string;
    command: string;
    workingDir: string;
    reason: string;
    diffPreview: string;
    requestedParams: string;
    deny: string;
    approveAndRun: string;
  };
  modals: {
    searchPlaceholder: string;
    searchEmpty: string;
    searching: string;
    searchNoResults: string;
    searchConversations: string;
    searchMemories: string;
    searchProjectFiles: string;
    memoryTitle: string;
    memoryInject: string;
    memoryPlaceholder: string;
    memorySave: string;
    memorySearchPlaceholder: string;
    memoryLoading: string;
    memoryEmpty: string;
    memoryHint: string;
    memorySecurityFooter: string;
    memoryStoredCount: string;
    memoryTiers: {
      all: string;
      long_term: string;
      short_term: string;
      project: string;
      task: string;
    };
    toolsTitle: string;
    toolsPermissionsBtn: string;
    toolsEnableAgentBtn: string;
    toolsLocalAgentBanner: string;
    toolsAuditLog: string;
    toolsAuditEmpty: string;
    toolsCategory: string;
    toolsApprovalReq: string;
    toolsSafeAuto: string;
    toolsCategories: {
      all: string;
      file: string;
      development: string;
      system: string;
      browser: string;
    };
    projectsTitle: string;
    newProject: string;
    noProjects: string;
    createProjectTitle: string;
    projectName: string;
    projectDesc: string;
    projectRoot: string;
    projectInstructions: string;
    createWorkspace: string;
    newProjectChat: string;
    saveInstructions: string;
    approvedProjectFiles: string;
    addFile: string;
    noProjectFiles: string;
    projectMemory: string;
    noProjectMemory: string;
    selectProjectEmpty: string;
  };
  settings: {
    title: string;
    sections: {
      general: string;
      models: string;
      memory: string;
      voice: string;
      tools: string;
      privacy: string;
      about: string;
    };
    appearance: string;
    appearanceDesc: string;
    dark: string;
    light: string;
    languageLabel: string;
    languageDesc: string;
    compactMode: string;
    compactModeDesc: string;
    openLastChat: string;
    openLastChatDesc: string;
    modelsTitle: string;
    ollamaEndpoint: string;
    connectionStatus: string;
    configuredModels: string;
    installed: string;
    notDetected: string;
    temperature: string;
    contextWindow: string;
    memoryTitle: string;
    enableMemoryContext: string;
    voiceTitle: string;
    engine: string;
    stt: string;
    tts: string;
    available: string;
    unavailableRuntime: string;
    speechRate: string;
    systemVoice: string;
    systemDefault: string;
    toolsTitle: string;
    manageLocalAgent: string;
    permissionPosture: string;
    postureBalanced: string;
    postureStrict: string;
    postureTrusted: string;
    authorizedPaths: string;
    serverWorkspaceRoot: string;
    activeProjectScope: string;
    localAgentPermissions: string;
    guardrailsTitle: string;
    allowedCommands: string;
    blockedFilesDirs: string;
    registeredTools: string;
    privacyTitle: string;
    localOnlyMode: string;
    localOnlyModeDesc: string;
    allowWebSearch: string;
    allowWebSearchDesc: string;
    aboutTitle: string;
    version: string;
    runtimeBridge: string;
    platformArch: string;
    sqliteDb: string;
    dbSize: string;
    storedRecords: string;
    exportBackup: string;
    restoreBackup: string;
  };
  studio: {
    title: string;
    collapse: string;
    tabs: {
      files: string;
      preview: string;
      terminal: string;
      browser: string;
      activity: string;
    };
    files: {
      explorer: string;
      searchFilesPlaceholder: string;
      newFile: string;
      newFolder: string;
      refresh: string;
      noFileSelected: string;
      selectFileHint: string;
      saveFile: string;
      diffView: string;
      history: string;
      rollbackLast: string;
      rename: string;
      deleteFile: string;
      unsavedChanges: string;
      savedSuccess: string;
      backupsTitle: string;
      restoreVersion: string;
      noBackups: string;
      sourceLocalAgent: string;
      sourceWorkspaceSandbox: string;
    };
    preview: {
      title: string;
      scaffoldHtml: string;
      scaffoldReact: string;
      projectNamePlaceholder: string;
      startServer: string;
      stopServer: string;
      restartServer: string;
      reloadIframe: string;
      desktop: string;
      tablet: string;
      mobile: string;
      noActivePreview: string;
      noActivePreviewDesc: string;
      consoleErrors: string;
      clearErrors: string;
      noErrors: string;
      runningAt: string;
      cloudNotice: string;
    };
    terminal: {
      title: string;
      newSession: string;
      closeSession: string;
      commandPlaceholder: string;
      run: string;
      clearOutput: string;
      analyzeWithAi: string;
      runningProcesses: string;
      noSession: string;
      allowlistHint: string;
      cloudNotice: string;
    };
    browser: {
      title: string;
      urlPlaceholder: string;
      go: string;
      screenshot: string;
      inspectDom: string;
      detectErrors: string;
      viewportDesktop: string;
      viewportMobile: string;
      tabs: string;
      newTab: string;
      errorsTab: string;
      domTab: string;
      requiresLocalAgent: string;
    };
  };
}

export const TRANSLATIONS: Record<AppLanguage, TranslationCatalog> = {
  ar: {
    common: {
      brand: 'NOVAIR AI',
      cancel: 'إلغاء',
      save: 'حفظ',
      saveChanges: 'حفظ التغييرات',
      saving: 'جاري الحفظ...',
      delete: 'حذف',
      rename: 'إعادة تسمية',
      edit: 'تعديل',
      close: 'إغلاق',
      dismiss: 'إخفاء',
      copy: 'نسخ',
      copied: 'تم النسخ',
      retry: 'إعادة المحاولة',
      refresh: 'تحديث',
      search: 'بحث',
      add: 'إضافة',
      create: 'إنشاء',
      loading: 'جاري التحميل...',
      ready: 'جاهز',
      offline: 'غير متصل',
      active: 'مفعّل',
      select: 'تحديد',
      standby: 'وضع الاستعداد',
      enabled: 'مفعّل',
      disabled: 'معطّل',
      stop: 'إيقاف',
      start: 'تشغيل',
      restart: 'إعادة تشغيل',
      open: 'فتح',
      back: 'رجوع',
      forward: 'تقدم',
    },
    nav: {
      workspace: 'مساحة العمل',
      studio: 'الاستوديو',
      models: 'النماذج',
      memory: 'الذاكرة',
      tools: 'الأدوات',
      activity: 'النشاط',
      newChat: 'محادثة جديدة',
      openSidebar: 'فتح القائمة الجانبية',
      collapseSidebar: 'طي القائمة الجانبية',
      ollamaReady: 'Ollama جاهز',
      cloudPreview: 'معاينة سحابية',
      checkingOllama: 'فحص Ollama',
      agentLinked: 'الوكيل متصل',
      agentOffline: 'الوكيل غير متصل',
      retryOllamaTitle: 'إعادة فحص اتصال Ollama',
      localAgentStatusTitle: 'حالة وكيل NOVAIR المحلي على macOS',
      toggleActivityTitle: 'إظهار أو إخفاء لوحة النشاط والوكيل',
      toggleStudioTitle: 'فتح أو إغلاق بيئة التطوير والمعاينة (Cmd/Ctrl+J)',
    },
    sidebar: {
      newChat: 'محادثة جديدة',
      filterChats: 'تصفية المحادثات...',
      clearFilter: 'مسح البحث',
      deepSearch: 'البحث العميق في المعرفة',
      savedChats: 'المحادثات المحفوظة',
      projects: 'المشاريع',
      manage: 'إدارة',
      allWorkspaces: 'جميع مساحات العمل',
      noSavedChats: 'لا توجد محادثات محفوظة بعد.',
      noChatsYet: 'لا توجد محادثات بعد. ابدأ محادثة جديدة بالأعلى.',
      deleteChatConfirm: 'حذف المحادثة؟',
      saveChat: 'حفظ المحادثة',
      removeSaved: 'إزالة من المحفوظات',
      settings: 'الإعدادات',
      userProfileName: 'نوير وحيد',
      userWorkspaceLabel: 'بيئة macOS المحلية',
      dateToday: 'اليوم',
      dateYesterday: 'أمس',
      dateLast7Days: 'آخر 7 أيام',
      dateOlder: 'أقدم',
    },
    home: {
      badgeLeft: 'ذكاء اصطناعي محلي ومستقل',
      badgeRight: 'أصلي لـ macOS و Ollama',
      heroPrefix: 'فكّر وطوّر أسرع مع منصة ذكاء شخصي مبنية على ',
      heroAccent1: 'الدقة',
      heroMid: ' و',
      heroAccent2: 'الخصوصية',
      heroDesc:
        'انتقل بسلاسة بين نماذج الاستنتاج والبرمجة المحلية عبر Ollama، نفّذ أدوات التطوير والملفات بأمان، وعاين مشاريعك حياً مع ذاكرة SQLite دائمة.',
      activeProject: 'المشروع النشط:',
      modelsTitle: 'توجيه النماذج الحية وحالة Ollama',
      modelsConnected: 'متصل على {url} · تم اكتشاف {count} نموذج محلي',
      modelsCloudPreview: 'وضع المعاينة السحابية · نماذج Ollama على جهازك معزولة عن الاستضافة السحابية',
      modelsChecking: 'جاري فحص خدمة Ollama المحلية...',
      retryConnection: 'إعادة فحص الاتصال',
      checking: 'جاري الفحص...',
      configure: 'الإعدادات',
      cloudBannerTitle: 'Ollama المحلي غير متاح داخل المعاينة السحابية',
      cloudBannerDesc:
        'جميع أدوات الواجهة وذاكرة SQLite واستكشاف الملفات تعمل بشكل فعلي. لتشغيل نماذج الذكاء على جهازك نفّذ: ',
      autoRoutingTitle: 'التوجيه الذكي التلقائي',
      autoRoutingDesc: 'يحلل سياق البرمجة أو التفكير والمرفقات ليختار النموذج الأنسب تلقائياً.',
      secAnalystRole: 'التفكير العام، التخطيط، والبحث والتحليل',
      qwenCoderRole: 'توليد الكود، تصحيح الأخطاء، وهيكلة البرمجيات',
      detectedModels: 'النماذج المحلية المكتشفة:',
      platformTitle: 'منصة تشغيل شخصية متكاملة للتطوير والأتمتة.',
      platformDesc:
        'بدون مخرجات وهمية أو إرسال بياناتك للسحابة. كل محادثة، ذاكرة، وتعديل ملف محفوظ داخل قاعدة SQLite المحلية على جهازك.',
      capRoutingTitle: 'توجيه تلقائي ذكي وإدارة الذاكرة لنماذج 30B',
      capRoutingDesc: 'يوجّه المهام بين نماذج التحليل والبرمجة مع تفريغ النموذج غير المستخدم لحماية الذاكرة.',
      capToolsTitle: 'أدوات تطوير وأتمتة متكاملة بصلاحيات واضحة',
      capToolsDesc: 'إدارة الملفات بمعاملات قابلة للتراجع، طرفية تفاعلية، معاينة حية، ومتصفح Playwright.',
      capMemoryTitle: 'ذاكرة SQLite دائمة من 4 طبقات',
      capMemoryDesc: 'تلتقط تلقائياً أوامر "تذكر أن..." مع إمكانية التعديل والحذف وحماية الأسرار.',
      capProjectsTitle: 'مساحات عمل مخصصة للمشاريع',
      capProjectsDesc: 'اربط تعليمات المشروع، ملفاته، ومجلد العمل في جلسات هندسية مركزة.',
      footerEngine: 'محرك SQLite و Ollama المحلي',
      startChat: 'بدء محادثة',
      projects: 'المشاريع',
      settings: 'الإعدادات',
      suggestions: [
        {
          id: 'scaffold-site',
          label: 'إنشاء موقع ومعاينة حية',
          prompt: 'أنشئ لي صفحة هبوط احترافية لموقع شركة تقنية حديثة داخل مجلد العمل ثم شغّل المعاينة الحية وتأكد من خلوها من الأخطاء.',
          mode: 'coding',
          agentMode: true,
        },
        {
          id: 'inspect-workspace',
          label: 'فحص ملفات المشروع',
          prompt: 'افحص ملفات مساحة العمل الحالية والاعتماديات، ثم لخّص البنية المعمارية للمشروع بالعربية.',
          mode: 'coding',
          agentMode: true,
          sendImmediately: true,
        },
        {
          id: 'arch-dive',
          label: 'تصميم معماري متكامل',
          prompt: 'قارن بين الخيارات المعمارية واقترح أنسب تصميم عملي لـ ',
          mode: 'general',
          agentMode: false,
        },
        {
          id: 'save-memory',
          label: 'حفظ تفضيل في الذاكرة',
          prompt: 'تذكر أنني أفضل كتابة كود TypeScript منظم ومختصر بدون تعقيد غير ضروري.',
          mode: 'general',
          agentMode: false,
        },
      ],
    },
    composer: {
      placeholder: 'اسأل NOVAIR AI أو اطلب بناء مشروع وتعديل ملفات... (Shift+Enter لسطر جديد، اسحب الملفات للتحليل)',
      listeningPlaceholder: 'جاري الاستماع... تحدث بوضوح في الميكروفون',
      attach: 'إرفاق',
      extracting: 'جاري الاستخراج...',
      attachTitle: 'إرفاق ملفات (TXT, MD, PDF, DOCX, JSON, CSV, كود)',
      autoRouting: 'توجيه تلقائي',
      autoDetail: 'يوجّه تلقائياً بين SEC Analyst و Qwen3 Coder',
      generalDetail: 'الاستنتاج العام والتخطيط والبحث',
      codingDetail: 'البرمجة وتصحيح الأخطاء والهيكلة',
      notPulled: 'غير محمّل',
      detectedLocalModels: 'نماذج Ollama المكتشفة',
      agent: 'وضع الوكيل',
      agentTitle: 'تفعيل أو إيقاف تنفيذ أدوات الوكيل المستقل',
      voiceStart: 'بدء الإملاء الصوتي',
      voiceStop: 'إيقاف الإملاء الصوتي',
      voiceUnavailable: 'التعرف الصوتي غير متاح في هذا المتصفح',
      stopGenerating: 'إيقاف التوليد',
      sendTitle: 'إرسال الرسالة (Enter)',
      footerNote: 'التنفيذ المحلي عبر Ollama على {url} · جميع المحادثات والذاكرة محفوظة في SQLite المحلي.',
    },
    messages: {
      editAndResend: 'تعديل وإعادة إرسال',
      saveAndResend: 'حفظ وإعادة إرسال',
      copyMessage: 'نسخ الرسالة',
      regenerate: 'إعادة التوليد',
      continue: 'متابعة التوليد',
      readAloud: 'قراءة صوتية',
      stopAudio: 'إيقاف الصوت',
      thinking: '{model} يفكر...',
      preparing: 'جاري التوجيه وتحضير الرد...',
      noResponse: 'لم يتم إرجاع نص.',
      cloudPreviewTitle: 'Ollama المحلي غير متاح في المعاينة السحابية',
      cloudPreviewDesc:
        'هذه المعاينة السحابية لا تستطيع الوصول إلى Ollama على جهازك macOS عبر http://localhost:11434. NOVAIR AI لا يولّد ردوداً وهمية.',
      diagnosticTitle: 'تشخيص اتصال Ollama',
      diagnosticFallback: 'تعذّر استقبال الرد المتدفق من Ollama المحلي.',
      modelSettings: 'إعدادات النماذج',
      reason: 'السبب:',
      input: 'المدخلات:',
      errorLabel: 'خطأ:',
      captured: 'لقطة من:',
      stopProcess: 'إيقاف العملية',
      retryTool: 'إعادة تشغيل الأداة',
      retrying: 'جاري إعادة المحاولة...',
      toolStatus: {
        completed: 'مكتمل',
        failed: 'فشل',
        denied: 'مرفوض',
        running: 'قيد التنفيذ',
        pending_approval: 'بانتظار الموافقة',
      },
    },
    banners: {
      cloudPreviewBar:
        'Ollama المحلي غير متاح في المعاينة السحابية · الواجهة وذاكرة SQLite والأدوات تعمل؛ شغّل محلياً على macOS للاستدلال الفعلي.',
    },
    activity: {
      title: 'النشاط والوكيل',
      closeTitle: 'إغلاق لوحة النشاط',
      modelRuntime: 'بيئة تشغيل النموذج',
      environment: 'البيئة النشطة',
      envCloud: 'معاينة سحابية',
      envTauri: 'تطبيق سطح المكتب Tauri',
      envLocal: 'تشغيل محلي',
      ollama: 'Ollama',
      connected: 'متصل',
      unavailablePreview: 'غير متاح بالمعاينة',
      disconnected: 'غير متصل',
      activeModel: 'النموذج النشط',
      agentMode: 'وضع الوكيل',
      enabledMode: 'مفعّل',
      standardChat: 'محادثة قياسية',
      localAgentTitle: 'وكيل NOVAIR المحلي (macOS)',
      check: 'فحص',
      status: 'الحالة',
      pairInstructions: 'شغّل npm run agent:start على جهاز Mac وأدخل رمز الاقتران الظاهر في الطرفية.',
      pairBtn: 'اقتران',
      startAndPair: 'تشغيل واقتران الوكيل المحلي',
      host: 'المضيف:',
      stopService: 'إيقاف الخدمة',
      disconnect: 'قطع الاتصال',
      agentPermissions: 'صلاحيات الوكيل',
      permittedWorkspaces: 'المجلدات المصرّح بها',
      workspacePlaceholder: '/Users/you/Projects/app',
      addWorkspaceTitle: 'إضافة مجلد عمل مصرح به',
      removeWorkspaceTitle: 'إزالة المجلد المصرح به',
      localProcesses: 'العمليات الجارية محلياً',
      logs: 'السجلات',
      hideLogs: 'إخفاء السجلات',
      noOutputYet: 'لم يتم التقاط مخرجات بعد.',
      currentTask: 'المهمة الحالية',
      taskEmptyAgent: 'أرسل طلباً مع تفعيل وضع الوكيل لمتابعة خطوات التنفيذ والأدوات هنا.',
      taskEmptyStandard: 'فعّل وضع الوكيل في صندوق الإدخال لتنفيذ مهام متعددة الخطوات على مساحة العمل.',
      runningTool: 'جاري تشغيل {tool}',
      recentActions: 'أحدث العمليات المنفذة',
      noToolsYet: 'لم يتم تنفيذ أي أدوات بعد.',
      permissions: {
        readOnly: { label: 'القراءة والاستعراض', desc: 'استعراض المجلدات، قراءة الكود، فحص السجلات والتطبيقات' },
        fileEditing: { label: 'تعديل وإنشاء الملفات', desc: 'إنشاء وتعديل الملفات مع نسخ احتياطية وتراجع' },
        terminalExecution: { label: 'تشغيل الطرفية', desc: 'تنفيذ أوامر CLI المعتمدة وخوادم التطوير' },
        browserControl: { label: 'التحكم بالمتصفح', desc: 'أتمتة Chrome/Chromium وفحص الصفحات عبر Playwright' },
        applicationControl: { label: 'تطبيقات macOS', desc: 'فتح VS Code و Terminal و Safari و Finder' },
      },
    },
    approval: {
      title: 'مطلوب إذن التنفيذ',
      operationSuffix: 'عملية',
      command: 'الأمر:',
      workingDir: 'مجلد العمل:',
      reason: 'السبب:',
      diffPreview: 'معاينة التعديلات (Diff)',
      requestedParams: 'المعاملات المطلوبة',
      deny: 'رفض',
      approveAndRun: 'موافقة وتشغيل',
    },
    modals: {
      searchPlaceholder: 'ابحث في المحادثات المحلية، ذاكرة SQLite، وملفات المشاريع...',
      searchEmpty: 'اكتب كلمة مفتاحية للبحث في سجل المحادثات والذاكرة وملفات المشاريع المحلية.',
      searching: 'جاري البحث في المعرفة المحلية...',
      searchNoResults: 'لم يتم العثور على نتائج مطابقة لـ "{query}".',
      searchConversations: 'المحادثات المحلية',
      searchMemories: 'الذاكرة المخزنة',
      searchProjectFiles: 'ملفات المشاريع',
      memoryTitle: 'إدارة الذاكرة',
      memoryInject: 'تضمين في المحادثات',
      memoryPlaceholder: 'أضف حقيقة أو تفضيلاً ليحفظه NOVAIR (أو قل "تذكر أن..." في المحادثة)...',
      memorySave: 'حفظ في الذاكرة',
      memorySearchPlaceholder: 'بحث في الذاكرة...',
      memoryLoading: 'جاري تحميل ذاكرة SQLite...',
      memoryEmpty: 'لا توجد عناصر مطابقة في الذاكرة.',
      memoryHint: 'يمكنك أيضاً كتابة "تذكر أن..." أو "Remember that..." في أي محادثة للحفظ التلقائي بأمان.',
      memorySecurityFooter: 'يتم حظر مفاتيح API وكلمات المرور والبيانات الحساسة تلقائياً من الحفظ.',
      memoryStoredCount: '{count} محفوظ',
      memoryTiers: {
        all: 'الكل',
        long_term: 'طويلة المدى',
        short_term: 'قصيرة المدى',
        project: 'المشروع',
        task: 'المهمة',
      },
      toolsTitle: 'الأدوات المعزولة وسياسة التنفيذ',
      toolsPermissionsBtn: 'الصلاحيات والضوابط',
      toolsEnableAgentBtn: 'تفعيل وضع الوكيل',
      toolsLocalAgentBanner:
        'وكيل NOVAIR المحلي: أوامر الطرفية، فتح تطبيقات macOS، أتمتة Playwright، وتعديل الملفات بأمان تنفذ عبر خدمتك المحلية على 127.0.0.1:47719 وفق الصلاحيات المعتمدة.',
      toolsAuditLog: 'سجل التدقيق لأحدث عمليات التنفيذ',
      toolsAuditEmpty: 'لم يتم تسجيل تنفيذ أدوات بعد. فعّل وضع الوكيل لتمكين استخدام الأدوات.',
      toolsCategory: 'الفئة:',
      toolsApprovalReq: 'يتطلب موافقة صريحة',
      toolsSafeAuto: 'تشغيل تلقائي آمن بالوضع المتوازن',
      toolsCategories: {
        all: 'جميع الأدوات',
        file: 'الملفات',
        development: 'التطوير',
        system: 'النظام',
        browser: 'المتصفح',
      },
      projectsTitle: 'مساحات عمل المشاريع',
      newProject: 'مشروع جديد',
      noProjects: 'لم يتم إنشاء مساحات مشاريع بعد.',
      createProjectTitle: 'إنشاء مساحة عمل مشروع',
      projectName: 'اسم المشروع',
      projectDesc: 'الوصف',
      projectRoot: 'المسار النسبي لمجلد المشروع',
      projectInstructions: 'تعليمات ومعايير المشروع',
      createWorkspace: 'إنشاء مساحة العمل',
      newProjectChat: 'محادثة جديدة بالمشروع',
      saveInstructions: 'حفظ التعليمات',
      approvedProjectFiles: 'ملفات المشروع المعتمدة',
      addFile: 'إضافة ملف',
      noProjectFiles: 'لم يتم فهرسة ملفات للمشروع بعد.',
      projectMemory: 'ذاكرة المشروع',
      noProjectMemory: 'لا توجد ذاكرة معزولة مسجلة لهذا المشروع بعد.',
      selectProjectEmpty: 'اختر مساحة مشروع أو أنشئ مساحة جديدة لعزل الملفات والتعليمات والمحادثات.',
    },
    settings: {
      title: 'إعدادات NOVAIR AI',
      sections: {
        general: 'عام',
        models: 'النماذج والذكاء',
        memory: 'الذاكرة',
        voice: 'الصوت',
        tools: 'الأدوات والصلاحيات',
        privacy: 'الخصوصية',
        about: 'حول التطبيق والتشخيص',
      },
      appearance: 'المظهر',
      appearanceDesc: 'الوضع الداكن الأنيق أو الوضع النهاري الواضح',
      dark: 'داكن',
      light: 'فاتح',
      languageLabel: 'لغة الواجهة',
      languageDesc: 'العربية افتراضياً مع دعم كامل لـ RTL أو الإنجليزية',
      compactMode: 'تباعد مضغوط للرسائل',
      compactModeDesc: 'عرض أكثر كثافة للمحادثات الهندسية الطويلة',
      openLastChat: 'فتح آخر محادثة عند التشغيل',
      openLastChatDesc: 'استئناف آخر جلسة عمل تلقائياً',
      modelsTitle: 'نماذج الذكاء الاصطناعي و Ollama',
      ollamaEndpoint: 'عنوان خدمة Ollama API',
      connectionStatus: 'حالة الاتصال',
      configuredModels: 'النماذج المحلية المعرفة (حصر تحميل نموذج واحد بذاكرة 30B)',
      installed: 'مثبّت',
      notDetected: 'غير مكتشف',
      temperature: 'درجة الإبداع (Temperature)',
      contextWindow: 'سعة السياق (Context Window)',
      memoryTitle: 'ذاكرة SQLite الدائمة',
      enableMemoryContext: 'تفعيل سياق الذاكرة',
      voiceTitle: 'التفاعل الصوتي',
      engine: 'المحرك:',
      stt: 'تحويل الكلام إلى نص:',
      tts: 'تحويل النص إلى كلام:',
      available: 'متاح',
      unavailableRuntime: 'غير متاح في هذه البيئة',
      speechRate: 'سرعة النطق',
      systemVoice: 'صوت النظام',
      systemDefault: 'الافتراضي للنظام',
      toolsTitle: 'صلاحيات الوكيل ومسارات العمل وضوابط الأمان',
      manageLocalAgent: 'إدارة الوكيل المحلي',
      permissionPosture: 'سياسة الموافقة على الأدوات',
      postureBalanced: 'متوازن (تشغيل القراءة تلقائياً، وتأكيد التعديل والأوامر)',
      postureStrict: 'صارم (طلب موافقة لكل أداة)',
      postureTrusted: 'موثوق داخل مساحة العمل (تنفيذ القراءة والتعديل تلقائياً)',
      authorizedPaths: 'مسارات الأدوات المحلية المصرح بها',
      serverWorkspaceRoot: 'جذر مساحة عمل الخادم',
      activeProjectScope: 'نطاق المشروع النشط',
      localAgentPermissions: 'صلاحيات جهاز الوكيل المحلي',
      guardrailsTitle: 'ضوابط الأمان النشطة',
      allowedCommands: 'الأوامر المسموحة في الطرفية',
      blockedFilesDirs: 'الملفات والمجلدات الحساسة المحظورة',
      registeredTools: 'الأدوات المسجلة',
      privacyTitle: 'الخصوصية والتحكم في البيانات',
      localOnlyMode: 'وضع العمل المحلي الصارم فقط',
      localOnlyModeDesc: 'يحظر جميع أدوات البحث والويب الخارجية ويبقي كل شيء محلياً عبر Ollama.',
      allowWebSearch: 'السماح بالبحث الخارجي عند الموافقة',
      allowWebSearchDesc: 'يسمح للوكيل بطلب إذنك للبحث في الويب العام عند الحاجة',
      aboutTitle: 'حول NOVAIR AI والتشخيص الفني',
      version: 'الإصدار',
      runtimeBridge: 'جسر التشغيل',
      platformArch: 'النظام والمعمارية',
      sqliteDb: 'قاعدة بيانات SQLite',
      dbSize: 'حجم قاعدة البيانات',
      storedRecords: 'السجلات المخزنة',
      exportBackup: 'تصدير نسخة احتياطية JSON',
      restoreBackup: 'استعادة نسخة احتياطية',
    },
    studio: {
      title: 'استوديو التطوير والمعاينة',
      collapse: 'طي الاستوديو',
      tabs: {
        files: 'الملفات والمحرر',
        preview: 'المعاينة الحية',
        terminal: 'الطرفية',
        browser: 'المتصفح الذكي',
        activity: 'النشاط',
      },
      files: {
        explorer: 'مستعرض الملفات',
        searchFilesPlaceholder: 'بحث عن ملف بالاسم...',
        newFile: 'ملف جديد',
        newFolder: 'مجلد جديد',
        refresh: 'تحديث الشجرة',
        noFileSelected: 'اختر ملفاً لعرضه أو تعديله',
        selectFileHint: 'يمكنك تصفح شجرة المشروع، تعديل الكود، فحص الفروقات، أو التراجع عن آخر معاملة تعديل.',
        saveFile: 'حفظ الملف',
        diffView: 'معاينة التعديلات',
        history: 'النسخ الاحتياطية',
        rollbackLast: 'تراجع عن آخر دفعة تعديلات',
        rename: 'إعادة تسمية',
        deleteFile: 'حذف الملف',
        unsavedChanges: 'تعديلات غير محفوظة',
        savedSuccess: 'تم حفظ الملف وإنشاء نسخة احتياطية',
        backupsTitle: 'سجل النسخ الاحتياطية للملف',
        restoreVersion: 'استعادة',
        noBackups: 'لا توجد نسخ احتياطية مسجلة بعد',
        sourceLocalAgent: 'وكيل macOS المحلي',
        sourceWorkspaceSandbox: 'مساحة عمل الخادم',
      },
      preview: {
        title: 'محرك المعاينة الحية للمشاريع',
        scaffoldHtml: 'مشروع HTML/CSS/JS',
        scaffoldReact: 'مشروع React + Vite',
        projectNamePlaceholder: 'اسم مجلد المشروع (مثال: my-landing-page)',
        startServer: 'تشغيل المعاينة',
        stopServer: 'إيقاف الخادم',
        restartServer: 'إعادة تشغيل',
        reloadIframe: 'تحديث المعاينة',
        desktop: 'سطح المكتب',
        tablet: 'جهاز لوحي',
        mobile: 'جوال',
        noActivePreview: 'لا يوجد خادم معاينة نشط حالياً',
        noActivePreviewDesc: 'أنشئ مشروعاً سريعاً أو اختر مجلد مشروع داخل مساحة العمل لتشغيل خادم محلي حقيقي ومعاينة النتيجة حياً.',
        consoleErrors: 'سجل أخطاء التشغيل والكونسول',
        clearErrors: 'مسح الأخطاء',
        noErrors: 'لا توجد أخطاء JS أو شبكة مسجلة.',
        runningAt: 'يعمل الآن على',
        cloudNotice: 'أنت في المعاينة السحابية؛ يتم بناء الملفات محلياً في مساحة الخادم وتشغيل الخادم المعزول محظور في البيئات العامة.',
      },
      terminal: {
        title: 'الطرفية التفاعلية المدمجة',
        newSession: 'جلسة جديدة',
        closeSession: 'إغلاق الجلسة',
        commandPlaceholder: 'أدخل أمراً مسموحاً مثل: git status أو npm run lint أو ls -la ...',
        run: 'تنفيذ',
        clearOutput: 'مسح الشاشة',
        analyzeWithAi: 'تحليل الخطأ بالذكاء الاصطناعي',
        runningProcesses: 'العمليات النشطة',
        noSession: 'لا توجد جلسة طرفية مفتوحة. أنشئ جلسة جديدة أو شغّل أمراً.',
        allowlistHint: 'أوامر مصرح بها فقط (shell: false): npm, npx, node, git, tsx, tsc, vite, cargo, python3, ls, pwd...',
        cloudNotice: 'تنفيذ أوامر الطرفية على جهازك يتطلب ربط وكيل macOS المحلي (npm run agent:start).',
      },
      browser: {
        title: 'المتصفح الذكي و Playwright',
        urlPlaceholder: 'https://example.com أو http://localhost:4173',
        go: 'انتقال',
        screenshot: 'التقاط شاشة',
        inspectDom: 'فحص DOM والتخطيط',
        detectErrors: 'فحص الأخطاء',
        viewportDesktop: 'شاشة مكتبية',
        viewportMobile: 'شاشة جوال',
        tabs: 'التبويبات المفتوحة',
        newTab: 'تبويب جديد',
        errorsTab: 'الأخطاء والكونسول',
        domTab: 'بنية الصفحة والعناصر',
        requiresLocalAgent: 'يتطلب تشغيل واقتران NOVAIR Local Agent مع تفعيل صلاحية Browser Control.',
      },
    },
  },
  en: {
    common: {
      brand: 'NOVAIR AI',
      cancel: 'Cancel',
      save: 'Save',
      saveChanges: 'Save Changes',
      saving: 'Saving...',
      delete: 'Delete',
      rename: 'Rename',
      edit: 'Edit',
      close: 'Close',
      dismiss: 'Dismiss',
      copy: 'Copy',
      copied: 'Copied',
      retry: 'Retry',
      refresh: 'Refresh',
      search: 'Search',
      add: 'Add',
      create: 'Create',
      loading: 'Loading...',
      ready: 'Ready',
      offline: 'Offline',
      active: 'Active',
      select: 'Select',
      standby: 'Standby',
      enabled: 'Enabled',
      disabled: 'Disabled',
      stop: 'Stop',
      start: 'Start',
      restart: 'Restart',
      open: 'Open',
      back: 'Back',
      forward: 'Forward',
    },
    nav: {
      workspace: 'Workspace',
      studio: 'Studio',
      models: 'Models',
      memory: 'Memory',
      tools: 'Tools',
      activity: 'Activity',
      newChat: 'New Chat',
      openSidebar: 'Open sidebar',
      collapseSidebar: 'Collapse sidebar',
      ollamaReady: 'Ollama Ready',
      cloudPreview: 'Cloud Preview',
      checkingOllama: 'Checking Ollama',
      agentLinked: 'Agent Linked',
      agentOffline: 'Agent Offline',
      retryOllamaTitle: 'Retry Ollama connection',
      localAgentStatusTitle: 'NOVAIR Local Agent connection status',
      toggleActivityTitle: 'Toggle Activity & Agent panel',
      toggleStudioTitle: 'Toggle Workspace Studio (Cmd/Ctrl+J)',
    },
    sidebar: {
      newChat: 'New Chat',
      filterChats: 'Filter chats...',
      clearFilter: 'Clear filter',
      deepSearch: 'Deep Knowledge Search',
      savedChats: 'Saved Conversations',
      projects: 'Projects',
      manage: 'Manage',
      allWorkspaces: 'All Workspaces',
      noSavedChats: 'No saved conversations yet.',
      noChatsYet: 'No conversations yet. Start a new chat above.',
      deleteChatConfirm: 'Delete chat?',
      saveChat: 'Save conversation',
      removeSaved: 'Remove from saved',
      settings: 'Settings',
      userProfileName: 'Novair Waheed',
      userWorkspaceLabel: 'Local macOS Workspace',
      dateToday: 'Today',
      dateYesterday: 'Yesterday',
      dateLast7Days: 'Previous 7 Days',
      dateOlder: 'Older',
    },
    home: {
      badgeLeft: 'Local-First Autonomous Intelligence',
      badgeRight: 'macOS & Ollama Native',
      heroPrefix: 'Think and build faster with personal AI engineered for ',
      heroAccent1: 'precision',
      heroMid: ' and ',
      heroAccent2: 'privacy',
      heroDesc:
        'Switch seamlessly between local Ollama reasoning and coding models, run sandboxed workspace tools, preview apps live, and keep persistent SQLite memory.',
      activeProject: 'Active Project:',
      modelsTitle: 'Live Model Routing & Ollama Status',
      modelsConnected: 'Connected to {url} · {count} local model(s) detected',
      modelsCloudPreview: 'Cloud preview detected · Local Ollama on your Mac is isolated from hosted previews',
      modelsChecking: 'Checking local Ollama runtime...',
      retryConnection: 'Retry Connection',
      checking: 'Checking...',
      configure: 'Configure',
      cloudBannerTitle: 'Local Ollama unavailable in cloud preview',
      cloudBannerDesc:
        'All workspace features, SQLite persistence, Memory, and Tool safety logs work live. Run locally on macOS for live inference: ',
      autoRoutingTitle: 'Smart Auto Routing',
      autoRoutingDesc: 'Inspects coding, reasoning, and attachment context to select the optimal model automatically.',
      secAnalystRole: 'General reasoning, research & planning',
      qwenCoderRole: 'Code generation, debugging & architecture',
      detectedModels: 'Detected local models:',
      platformTitle: 'Built as a full personal AI development & operating platform.',
      platformDesc:
        'No fake outputs, no cloud data harvesting. Every conversation, memory entry, and tool audit record stays inside your local SQLite database.',
      capRoutingTitle: 'Intelligent Auto-Routing & Single-Model Memory Safety',
      capRoutingDesc: 'Routes prompts between reasoning and coding models while unloading unused 30B weights cleanly.',
      capToolsTitle: 'Sandboxed Tools, Terminal, Preview & Browser Automation',
      capToolsDesc: 'Manage workspace files with atomic backups/rollback, run allowlisted commands, and inspect live previews.',
      capMemoryTitle: '4-Tier Persistent SQLite Memory',
      capMemoryDesc: 'Auto-captures explicit "Remember that..." instructions with edit/delete and credential filtering.',
      capProjectsTitle: 'Dedicated Project Workspaces',
      capProjectsDesc: 'Bind custom instructions, indexed files, and workspace directories into scoped engineering sessions.',
      footerEngine: 'Local SQLite & Ollama Engine',
      startChat: 'Start Chat',
      projects: 'Projects',
      settings: 'Settings',
      suggestions: [
        {
          id: 'scaffold-site',
          label: 'Build & preview web project',
          prompt: 'Create a modern landing page project inside the workspace, start live preview, and verify there are no runtime errors.',
          mode: 'coding',
          agentMode: true,
        },
        {
          id: 'inspect-workspace',
          label: 'Inspect workspace',
          prompt: 'Inspect the current workspace files and dependencies, then summarize the architecture.',
          mode: 'coding',
          agentMode: true,
          sendImmediately: true,
        },
        {
          id: 'arch-dive',
          label: 'Deep architectural dive',
          prompt: 'Compare architectural trade-offs and recommend the cleanest approach for ',
          mode: 'general',
          agentMode: false,
        },
        {
          id: 'save-memory',
          label: 'Save to long-term memory',
          prompt: 'Remember that I prefer concise TypeScript examples with strict typing and no boilerplate.',
          mode: 'general',
          agentMode: false,
        },
      ],
    },
    composer: {
      placeholder: 'Ask NOVAIR AI or build a project... (Shift+Enter for new line, drop files to analyze)',
      listeningPlaceholder: 'Listening... speak clearly into your microphone',
      attach: 'Attach',
      extracting: 'Extracting...',
      attachTitle: 'Attach files (TXT, MD, PDF, DOCX, JSON, CSV, code)',
      autoRouting: 'Auto Routing',
      autoDetail: 'Routes automatically between SEC Analyst & Qwen3 Coder',
      generalDetail: 'General reasoning, planning & research',
      codingDetail: 'Programming, debugging & architecture',
      notPulled: 'Not pulled',
      detectedLocalModels: 'Detected Local Models',
      agent: 'Agent',
      agentTitle: 'Toggle autonomous agent tool execution',
      voiceStart: 'Start voice input',
      voiceStop: 'Stop voice input',
      voiceUnavailable: 'Voice speech recognition unavailable in this browser',
      stopGenerating: 'Stop generating',
      sendTitle: 'Send message (Enter)',
      footerNote: 'Local inference via Ollama at {url} · All chats and memory stay in local SQLite.',
    },
    messages: {
      editAndResend: 'Edit and resend',
      saveAndResend: 'Save & Resend',
      copyMessage: 'Copy message',
      regenerate: 'Regenerate',
      continue: 'Continue',
      readAloud: 'Read aloud',
      stopAudio: 'Stop audio',
      thinking: '{model} is thinking...',
      preparing: 'Routing and preparing response...',
      noResponse: 'No response generated.',
      cloudPreviewTitle: 'Local Ollama unavailable in cloud preview',
      cloudPreviewDesc:
        'This hosted preview cannot access Ollama running on your Mac at http://localhost:11434. NOVAIR AI never simulates AI output.',
      diagnosticTitle: 'Ollama Connection Diagnostic',
      diagnosticFallback: 'Unable to stream response from local Ollama.',
      modelSettings: 'Model Settings',
      reason: 'Reason:',
      input: 'Input:',
      errorLabel: 'Error:',
      captured: 'Captured:',
      stopProcess: 'Stop Process',
      retryTool: 'Retry Tool',
      retrying: 'Retrying...',
      toolStatus: {
        completed: 'completed',
        failed: 'failed',
        denied: 'denied',
        running: 'running',
        pending_approval: 'pending approval',
      },
    },
    banners: {
      cloudPreviewBar:
        'Local Ollama unavailable in cloud preview · All UI, SQLite memory, and tools stay operational; run locally on macOS for Ollama inference.',
    },
    activity: {
      title: 'Activity & Agent',
      closeTitle: 'Close activity panel',
      modelRuntime: 'Model Runtime',
      environment: 'Environment',
      envCloud: 'Cloud Preview',
      envTauri: 'Tauri Desktop',
      envLocal: 'Local Dev',
      ollama: 'Ollama',
      connected: 'Connected',
      unavailablePreview: 'Unavailable in preview',
      disconnected: 'Disconnected',
      activeModel: 'Active Model',
      agentMode: 'Agent Mode',
      enabledMode: 'Enabled',
      standardChat: 'Standard Chat',
      localAgentTitle: 'NOVAIR Local Agent',
      check: 'Check',
      status: 'Status',
      pairInstructions: 'Run npm run agent:start on your Mac and enter the pairing code shown in Terminal.',
      pairBtn: 'Pair',
      startAndPair: 'Start & Pair Local Agent',
      host: 'Host:',
      stopService: 'Stop Service',
      disconnect: 'Disconnect',
      agentPermissions: 'Agent Permissions',
      permittedWorkspaces: 'Permitted Workspaces',
      workspacePlaceholder: '/Users/you/Projects/app',
      addWorkspaceTitle: 'Add workspace directory',
      removeWorkspaceTitle: 'Remove permitted workspace',
      localProcesses: 'Local Processes',
      logs: 'Logs',
      hideLogs: 'Hide logs',
      noOutputYet: 'No output captured yet.',
      currentTask: 'Current Task',
      taskEmptyAgent: 'Send a request with Agent Mode enabled to inspect execution steps and tool results here.',
      taskEmptyStandard: 'Enable Agent Mode in the composer to run multi-step workspace tools.',
      runningTool: 'Running {tool}',
      recentActions: 'Recent Actions',
      noToolsYet: 'No tools executed yet.',
      permissions: {
        readOnly: { label: 'Read-Only Access', desc: 'List files, read code, inspect logs & apps' },
        fileEditing: { label: 'File Editing', desc: 'Create folders/files & edit with backups' },
        terminalExecution: { label: 'Terminal Execution', desc: 'Run allowlisted CLI commands & dev servers' },
        browserControl: { label: 'Browser Control', desc: 'Playwright URL open, inspect, click & fill' },
        applicationControl: { label: 'macOS Apps', desc: 'Open VS Code, Terminal, Safari, Finder' },
      },
    },
    approval: {
      title: 'Permission Required',
      operationSuffix: 'operation',
      command: 'Command:',
      workingDir: 'Working Directory:',
      reason: 'Reason:',
      diffPreview: 'Diff Preview',
      requestedParams: 'Requested Parameters',
      deny: 'Deny',
      approveAndRun: 'Approve & Run',
    },
    modals: {
      searchPlaceholder: 'Search local conversations, SQLite memory, and project files...',
      searchEmpty: 'Type a keyword to search local SQLite chat history, memories, and project files.',
      searching: 'Searching local knowledge...',
      searchNoResults: 'No local matches found for "{query}".',
      searchConversations: 'Local Conversations',
      searchMemories: 'Stored Memory',
      searchProjectFiles: 'Project Files',
      memoryTitle: 'Memory Manager',
      memoryInject: 'Inject into chat',
      memoryPlaceholder: "Add a verified fact or preference (or say 'Remember that...' in chat)...",
      memorySave: 'Save Memory',
      memorySearchPlaceholder: 'Search memories...',
      memoryLoading: 'Loading SQLite memories...',
      memoryEmpty: 'No memories match the current filter.',
      memoryHint: 'You can also type "Remember that..." or "تذكر أن..." directly inside any conversation.',
      memorySecurityFooter: 'API keys, tokens, and private credentials are automatically blocked from persistent memory.',
      memoryStoredCount: '{count} stored',
      memoryTiers: {
        all: 'All Tiers',
        long_term: 'Long-Term',
        short_term: 'Short-Term',
        project: 'Project',
        task: 'Task',
      },
      toolsTitle: 'Sandboxed Tools & Execution Policy',
      toolsPermissionsBtn: 'Permissions & Guardrails',
      toolsEnableAgentBtn: 'Enable Agent Mode',
      toolsLocalAgentBanner:
        'NOVAIR Local Agent: Terminal, macOS application launching, Playwright browser automation, and safe file editing execute exclusively on your paired Mac service (127.0.0.1:47719).',
      toolsAuditLog: 'Recent Tool Execution Audit Log',
      toolsAuditEmpty: 'No tool executions recorded yet. Enable Agent Mode in the composer to let NOVAIR run tools.',
      toolsCategory: 'Category:',
      toolsApprovalReq: 'Approval required',
      toolsSafeAuto: 'Safe auto-run in balanced mode',
      toolsCategories: {
        all: 'All Tools',
        file: 'Files',
        development: 'Development',
        system: 'System',
        browser: 'Browser',
      },
      projectsTitle: 'Project Workspaces',
      newProject: 'New Project',
      noProjects: 'No project workspaces created yet.',
      createProjectTitle: 'Create Project Workspace',
      projectName: 'Project Name',
      projectDesc: 'Description',
      projectRoot: 'Relative Workspace Root',
      projectInstructions: 'Project Instructions',
      createWorkspace: 'Create Workspace',
      newProjectChat: 'New Project Chat',
      saveInstructions: 'Save Instructions',
      approvedProjectFiles: 'Approved Project Files',
      addFile: 'Add File',
      noProjectFiles: 'No project files indexed yet.',
      projectMemory: 'Project Memory',
      noProjectMemory: 'No isolated memories recorded for this project yet.',
      selectProjectEmpty: 'Select a project workspace or create one to isolate files, instructions, and conversations.',
    },
    settings: {
      title: 'NOVAIR Settings',
      sections: {
        general: 'General',
        models: 'AI Models',
        memory: 'Memory',
        voice: 'Voice',
        tools: 'Tools & Permissions',
        privacy: 'Privacy',
        about: 'About & Diagnostics',
      },
      appearance: 'Appearance',
      appearanceDesc: 'Obsidian dark workspace or crisp daylight theme',
      dark: 'dark',
      light: 'light',
      languageLabel: 'Interface Language',
      languageDesc: 'Arabic RTL by default or English LTR',
      compactMode: 'Compact Message Spacing',
      compactModeDesc: 'Denser layout for long engineering threads',
      openLastChat: 'Open Most Recent Chat on Startup',
      openLastChatDesc: 'Resume previous session automatically',
      modelsTitle: 'AI Models & Ollama',
      ollamaEndpoint: 'Ollama API Endpoint',
      connectionStatus: 'Connection Status',
      configuredModels: 'Configured Local Models (Single-Model Mutual Exclusion Enforced)',
      installed: 'Installed',
      notDetected: 'Not detected',
      temperature: 'Temperature',
      contextWindow: 'Context Window',
      memoryTitle: 'Persistent SQLite Memory',
      enableMemoryContext: 'Enable memory context',
      voiceTitle: 'Voice Interaction',
      engine: 'Engine:',
      stt: 'Speech-to-Text:',
      tts: 'Text-to-Speech:',
      available: 'Available',
      unavailableRuntime: 'Unavailable in current runtime',
      speechRate: 'Speech Rate',
      systemVoice: 'System Voice',
      systemDefault: 'System Default',
      toolsTitle: 'Agent Permissions, Tool Paths & Guardrails',
      manageLocalAgent: 'Manage Local Agent',
      permissionPosture: 'Agent Permission Posture',
      postureBalanced: 'Balanced (Auto-run reads, confirm writes & commands)',
      postureStrict: 'Strict (Confirm every tool call)',
      postureTrusted: 'Workspace-Trusted (Auto-run project reads & edits)',
      authorizedPaths: 'Authorized Local Tool Paths',
      serverWorkspaceRoot: 'Server Workspace Root',
      activeProjectScope: 'Active Project Scope',
      localAgentPermissions: 'Local Agent Device Permissions',
      guardrailsTitle: 'Active Safety Guardrails',
      allowedCommands: 'Allowed CLI Commands',
      blockedFilesDirs: 'Blocked Secret Files & Directories',
      registeredTools: 'Registered Tools',
      privacyTitle: 'Privacy & Data Controls',
      localOnlyMode: 'Strict Local-Only Mode',
      localOnlyModeDesc: 'Blocks all outbound browser/web-search tools. Inference remains 100% local via Ollama.',
      allowWebSearch: 'Allow Approved Web Search Tool',
      allowWebSearchDesc: 'Permits agent to request explicit approval for public web searches',
      aboutTitle: 'About NOVAIR AI & Diagnostics',
      version: 'Version',
      runtimeBridge: 'Runtime Bridge',
      platformArch: 'Platform / Arch',
      sqliteDb: 'SQLite Database',
      dbSize: 'Database Size',
      storedRecords: 'Stored Records',
      exportBackup: 'Export JSON Backup',
      restoreBackup: 'Restore Backup',
    },
    studio: {
      title: 'Workspace Studio',
      collapse: 'Collapse Studio',
      tabs: {
        files: 'Files & Editor',
        preview: 'Live Preview',
        terminal: 'Terminal',
        browser: 'Browser Agent',
        activity: 'Activity',
      },
      files: {
        explorer: 'File Explorer',
        searchFilesPlaceholder: 'Search files by name...',
        newFile: 'New File',
        newFolder: 'New Folder',
        refresh: 'Refresh tree',
        noFileSelected: 'Select a file to view or edit',
        selectFileHint: 'Browse workspace tree, edit source code, view diffs, or rollback multi-file transactions.',
        saveFile: 'Save File',
        diffView: 'Diff Preview',
        history: 'Backups',
        rollbackLast: 'Rollback Last Batch',
        rename: 'Rename',
        deleteFile: 'Delete File',
        unsavedChanges: 'Unsaved changes',
        savedSuccess: 'File saved with timestamped backup',
        backupsTitle: 'File Backup History',
        restoreVersion: 'Restore',
        noBackups: 'No backups recorded yet',
        sourceLocalAgent: 'macOS Local Agent',
        sourceWorkspaceSandbox: 'Server Sandbox',
      },
      preview: {
        title: 'Live Project Preview Engine',
        scaffoldHtml: 'HTML/CSS/JS Project',
        scaffoldReact: 'React + Vite Project',
        projectNamePlaceholder: 'Project folder name (e.g. my-landing-page)',
        startServer: 'Start Preview',
        stopServer: 'Stop Server',
        restartServer: 'Restart',
        reloadIframe: 'Reload Preview',
        desktop: 'Desktop',
        tablet: 'Tablet',
        mobile: 'Mobile',
        noActivePreview: 'No active preview server',
        noActivePreviewDesc: 'Scaffold a starter project or select an existing workspace directory to run a real dev server and inspect live.',
        consoleErrors: 'Runtime Console & Network Errors',
        clearErrors: 'Clear',
        noErrors: 'No runtime JS or network errors captured.',
        runningAt: 'Running at',
        cloudNotice: 'Cloud preview active; files scaffold in server workspace while local isolated dev ports run on your Mac.',
      },
      terminal: {
        title: 'Integrated Interactive Terminal',
        newSession: 'New Session',
        closeSession: 'Close Session',
        commandPlaceholder: 'Enter allowlisted command e.g. git status, npm run lint, ls -la ...',
        run: 'Run',
        clearOutput: 'Clear',
        analyzeWithAi: 'Analyze Error with AI',
        runningProcesses: 'Active Processes',
        noSession: 'No open terminal session. Start a new session or run a command.',
        allowlistHint: 'Allowlisted executables only (shell: false): npm, npx, node, git, tsx, tsc, vite, cargo, python3, ls, pwd...',
        cloudNotice: 'Device terminal execution requires pairing NOVAIR Local Agent (npm run agent:start).',
      },
      browser: {
        title: 'Automated Playwright Browser',
        urlPlaceholder: 'https://example.com or http://localhost:4173',
        go: 'Go',
        screenshot: 'Capture Screenshot',
        inspectDom: 'Inspect DOM',
        detectErrors: 'Detect Errors',
        viewportDesktop: 'Desktop View',
        viewportMobile: 'Mobile View',
        tabs: 'Open Tabs',
        newTab: 'New Tab',
        errorsTab: 'Errors & Console',
        domTab: 'DOM & Elements',
        requiresLocalAgent: 'Requires NOVAIR Local Agent paired with Browser Control permission enabled.',
      },
    },
  },
};

export function normalizeLanguage(lang?: string | null): AppLanguage {
  return lang === 'en' ? 'en' : 'ar';
}

export function formatTemplate(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_match, key: string) =>
    key in vars ? String(vars[key]) : `{${key}}`,
  );
}
