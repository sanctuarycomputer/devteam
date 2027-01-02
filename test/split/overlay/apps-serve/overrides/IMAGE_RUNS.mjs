// override IMAGE_RUNS sha256:48ed1a043094f1f61dc098ae3ca49664c58a0023ba41c04b8254c3596fbfa1e0
// apps@1 Serving (kit-984): main's IMAGE_RUNS with the hub app and its shared code as files, in place
// of hub.html, and serveAppFiles beside the seam's two.
// What the box image runs from its own copy of the kit, or relies on in a project's kit: a change to
// any of it since the minor the image was built at makes a release a minor (box-pins changed,
// test/contracts/image-changes.md). A new image command adds its parts here; a change that bumps a
// crossing's version is a minor whatever this list says. Anything not listed reaches the image at
// the next minor: staleness, never breakage, since the image is always a whole release. The file's
// rest (the imports, the Node check, the re-exec) always counts, so it isn't listed. The classifier's
// own parts are listed, so a change to the list is a minor.
const IMAGE_RUNS = {
  // whole files, as globs relative to the kit repo: the hub app and the shared code it imports are
  // what the image serves (apps@1 Serving, kit-984), so a change to either is a minor
  files: ['cloud/**', 'apps/hub/**', 'apps/dashboard/src/shared/**', 'docs/devteam/process/operator.md'],
  // parts of this file, as fileParts names them
  script: 'docs/devteam/scripts/devteam.mjs',
  parts: [
    // the handlers the machineWide expression dispatches to
    'cmdHub', 'cmdMachine', 'cmdOperatorThread', 'cmdRecover', 'cmdBoxPins',
    // what they are built from that serves only the image: the hub
    'probeHello', 'HUB_BODY_MAX', 'hubTurnOk', 'HUB_ACTIONS', 'startHub', 'hubLogger', 'imageHub',
    // the seam the hub sends its page through, and asks before its 404 (page-seam@1, kit-983), and the
    // export reader its files come from
    'servePage', 'servePageAsset', 'serveAppFiles', 'pagePolicy', 'pageHashes', 'dashRoutesNext',
    // recover --machine (a project's own recover runs from that project's kit, never the image's;
    // its recoverOne is listed below as a crossing, since it writes supervisor-up.json)
    'siblingOf', 'isAdopted', 'machineProjects', 'projectKit', 'projectJson', 'kitHasRecover', 'kitStartsGuarded', 'notedPaneOf', 'tmuxName', 'readUpList', 'recoverMachine',
    // machine status, tell, alert, pane-state, health
    'PANE_DIALOG', 'PANE_LIMIT_LINE', 'plainText', 'paneState', 'machineUsage', 'machineHealth', 'machineSpeaker', 'machineAlert', 'TELL_ENTER_TRIES', 'enterLanded', 'TELL_PREFIX', 'machineTell',
    // the failed owner actions the hub keeps and machine status counts (failed-sends=)
    'ACTION_FAILURES_MAX', 'hubFailuresFile', 'FAILURE_WORDS', 'FAILURE_RUN', 'FAILURE_ROLES', 'failureWhen', 'failureWriter', 'failureId', 'failureClean', 'failureIds', 'failureStrings', 'wordsSize', 'FAILURE_FILE_TYPES', 'fileExt', 'failureFold', 'failureLower', 'failureKey', 'failureUnquote', 'FAILURE_ID_TOKENS', 'failureScrub', 'FAILURE_CHECK', 'FAILURE_WITHHELD', 'failureVocab', 'failureVocabLoading', 'failureVocabLoad', 'failureKitWord', 'FAILURE_KIT_WORDS', 'FAILURE_KIT_REACH', 'failureLeaks', 'FAILURE_STRING_MAX', 'FAILURE_WORDS_MAX', 'failurePlain', 'FAILURE_PATH', 'failurePath', 'actionFailureLine', 'failureBy', 'FAILURE_SENDER_RATE', 'FAILURE_ALL_RATE', 'failureTimes', 'failureRateOk', 'failureSender', 'failureAllowed', 'failureHeldBack', 'appendActionFailure', 'appendActionFailureNow', 'ACTION_UNSURE', 'sentError', 'PAGE_FAILURE_KEYS', 'FAILURE_PAGE_SAID', 'FAILURE_PAGE_OTHER', 'FAILURE_KEYS', 'FAILURE_SAMPLES', 'failureShape', 'failureField', 'refusedFields', 'FAILURE_ROUTES', 'failureAction', 'pageFailure', 'pageFailureRateOk', 'readActionFailures', 'FAILURES_SHOWN', 'failurePairs', 'FAILURE_SAME_MS', 'failureGroups', 'failedSendsCount',
    'notedIn', 'openQuestionsOf', 'machineQuestions', 'utcDay', 'lastReview', 'harvestOf', 'machineKnowledge', 'vParts', 'versionBefore', 'portAnswers', 'hubLine', 'boxStatusLine',
    'box-memory', 'session-bounds', 'box-health-contract', 'box-health-sampler', 'box-health-processes', 'box-health-disk', 'box-health-state', 'box-health-pool', 'box-health-claude', 'box-health-park', 'box-health-room', 'box-boots', 'tmpMb', 'tmpLimits', 'machineBootNotice', 'machineEvents', 'machineLine', 'statusLastFile', 'partlyHeld', 'SUPERVISOR_IDLE_MS', 'supervisorIdleMinutes', 'OPERATOR_PR_MARK', 'OPERATOR_PR_WAIT_MS', 'operatorPrsLine', 'machineStatus',
    // operator threads
    'OPERATOR_THREAD_ID', 'OPERATOR_SUBJECT_MAX', 'OPERATOR_STARTING_MS', 'box', 'gatewayProofProblem', 'proofBody', 'operatorSession', 'operatorDir', 'operatorThreadsFile', 'operatorId', 'OPERATOR_PARTS',
    'operatorSubjectProblem', 'operatorLines', 'operatorThreads', 'operatorAppend', 'operatorLocked', 'tmuxAsk', 'OPERATOR_PANE_FORMAT', 'OPERATOR_MARK', 'operatorPaneRows', 'operatorPanes',
    'operatorStartFile', 'operatorStartNote', 'operatorStarting', 'operatorNoted', 'isShellPane', 'operatorSeat', 'operatorState', 'OPERATOR_OPENING', 'operatorStart', 'typeLine', 'OPERATOR_HELD',
    'operatorHeld', 'deliverToOperator', 'operatorDataFrame', 'operatorThreadUsage',
    // the files their turns carry (kit-724): the naming rules and the quoting, the checks, and the hub's
    // routes (a dashboard's too, from the project's own kit)
    'UPLOAD_MAX', 'UPLOAD_TOTAL', 'UPLOAD_FREE', 'UPLOAD_KEEP_MS', 'UPLOAD_STALL_MS', 'UPLOAD_NAME', 'UPLOAD_PART', 'UPLOAD_FOLDER', 'safeUploadName', 'shellQuote', 'dropPaste',
    'uploadsOnBox', 'laptopUploadsDir', 'uploadsRoot', 'droppedFileProblem', 'FILES_MAX', 'FILES_PATH_MAX', 'attachedFiles', 'UPLOAD_IMAGES', 'uploadType', 'serveLaptopUpload',
    'UPLOAD_REQUEST_MS', 'UPLOAD_BODY_MS', 'uploadLimits', 'uploadRootOk', 'sweepLaptopUploads', 'uploadsReceiving', 'receiveLaptopUpload',
    // box-pins (installed runs in the image; verify, check and bump beside it)
    'firstVersion', 'BOX_TOOLS', 'BOX_ARCHES', 'INTEGRITY', 'sumArgs', 'pinForm', 'escapeRe', 'HOLD_LIKE', 'readPins', 'pinsFile', 'releaseFlag', 'pinsBase', 'timedOut', 'unreachable', 'upstreamJson', 'notRelease', 'latestOf', 'holdText',
    'checkPins', 'pinsCheckLine', 'assetSum', 'bumpPins', 'BOX_PINS_USAGE',
    // the guards that let the image's commands run outside a project: the machineWide expression,
    // and the DEVTEAM_RUN guard in realPathMade's part, which repeats that list (the helpers homeAt
    // also calls, KIT_VIEWS, kitsOwnRepoAt, projectIn and repoLinksIn, are shared, so not listed)
    'homeAt', 'realPathMade',
    // the project-side parts the image relies on (the crossings): the presses the gateway signs and
    // a dashboard verifies, and the operator's role guard
    'gatewaySigned', 'termSigned', 'dashboardProofProblem', 'paneSigned', 'ownerSettingSigned', 'paneProofProblem', 'ownerSettingProofProblem', 'ownerTurnSigned', 'ownerTurnProofProblem', 'OPERATOR_READS', 'OPERATOR_SUBCOMMANDED',
    // the dispatcher and the operator's role guard (region dispatch), and what they read: the command
    // and its arguments
    'dispatch', 'command', 'parseArgs',
    // what keeps a project's kit read-only for the operator: no facts saved, no usage cache written, no host claim at a prompt
    'factsSaveAtExit', 'usageCache', 'cmdPrompt',
    // what the boot script calls in a project's kit: settings --get tmux_session, and the run/supervisor-pane record it reads and removes
    // (its name, its writers, when it is written, and the mark beside it, which the image reads through markedPane)
    'cmdSettings', 'tmuxSession', 'supervisorPaneFile', 'supervisorPaneMark', 'recordSupervisorPane', 'rememberSupervisorPane', 'markUpgradedPane', 'markedPane',
    // run/supervisor-up.json, which the boot script reads ("up": false) to choose whom to restore, and its writers, recover's own included
    'SUPERVISOR_UP_FILE', 'writeSupervisorUp', 'noteSupervisorFromTick', 'noteSupervisorSelf', 'recoverOne',
    // the ~/.devteam/repos-<port> records a project's kit writes and recover --machine reads
    'registerOnMachine', 'machineRepoDir',
    // a dashboard leaves the machine's hub to the image (dashboardHub); the hub's port, which names the
    // repos records too, and the block of ports a project's dashboard binds in, which the hub scans
    'dashboardHub', 'HUB_PORT', 'PORT_BASE', 'PORT_RANGE',
    // the classifier itself, and the readers it is built from, so a change to the list is a minor
    'IMAGE_RUNS', 'imageChanges', 'parts', 'globs',
  ],
};