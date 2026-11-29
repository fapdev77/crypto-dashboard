import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { X, Check, AlertCircle, Loader2, Sparkles, Server, Key, Sliders, ShieldCheck, RefreshCw, AlertTriangle, Cloud, Save, BookmarkCheck } from 'lucide-react';
import { AiModelConfig, AiProviderType } from '../../types/aiTypes';
import { aiConnectionTester, ConnectionTestResult, DiscoveredModel } from '../../services/ai/aiConnectionTester';
import { useAiSettingsStore } from '../../store/aiSettingsStore';
import { AppTooltip } from '../ui/Tooltip';
import toast from 'react-hot-toast';

interface AiModelModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (model: Omit<AiModelConfig, 'id'>, id?: string) => void;
  modelToEdit?: AiModelConfig | null;
}

const GEMINI_MODELS = [
  { id: 'gemini-3.8-flash', name: 'Gemini 3.8 Flash (Official - High Speed & Analytics)' },
  { id: 'gemini-flash-latest', name: 'Gemini Flash Latest (Official Alias)' },
  { id: 'gemini-3.1-flash-lite', name: 'Gemini 3.1 Flash-Lite (Low Latency & High RPM)' },
  { id: 'gemini-3.1-pro-preview', name: 'Gemini 3.1 Pro Preview (Complex Reasoning - Paid Tier)' },
  { id: 'custom', name: 'Other / Enter Custom Model ID...' },
];

export const AiModelModal: React.FC<AiModelModalProps> = ({
  isOpen,
  onClose,
  onSave,
  modelToEdit,
}) => {
  const { t } = useTranslation();
  const [name, setName] = useState('');
  const [provider, setProvider] = useState<AiProviderType>('gemini');
  const [modelId, setModelId] = useState('gemini-3.8-flash');
  const [isCustomGeminiModel, setIsCustomGeminiModel] = useState(false);
  const [baseUrl, setBaseUrl] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [showApiKey, setShowApiKey] = useState(false);
  const [isActive, setIsActive] = useState(true);
  const [isPrimary, setIsPrimary] = useState(false);
  const [isFallback, setIsFallback] = useState(false);
  const [fallbackOrder, setFallbackOrder] = useState(1);
  const [temperature, setTemperature] = useState(0.1);
  const [topP, setTopP] = useState(0.95);
  const [maxTokens, setMaxTokens] = useState(4096);
  const [systemInstruction, setSystemInstruction] = useState('');
  const [maxRpm, setMaxRpm] = useState(60);
  const [maxRpd, setMaxRpd] = useState(0);
  const [supportsTools, setSupportsTools] = useState<boolean>(true);

  const [isTesting, setIsTesting] = useState(false);
  const [testResult, setTestResult] = useState<ConnectionTestResult | null>(null);

  // Online models discovery state
  const [onlineModels, setOnlineModels] = useState<DiscoveredModel[]>([]);
  const [isFetchingModels, setIsFetchingModels] = useState(false);
  const [filterToolsOnly, setFilterToolsOnly] = useState<boolean>(true);

  // Validation layer on save
  const [isValidatingSave, setIsValidatingSave] = useState(false);
  const [saveValidationWarning, setSaveValidationWarning] = useState<{
    message: string;
    status?: string;
  } | null>(null);

  useEffect(() => {
    if (modelToEdit) {
      setName(modelToEdit.name);
      setProvider(modelToEdit.provider);
      setModelId(modelToEdit.modelId);
      const isKnownGemini = GEMINI_MODELS.some((m) => m.id === modelToEdit.modelId);
      setIsCustomGeminiModel(modelToEdit.provider === 'gemini' && !isKnownGemini);
      setBaseUrl(modelToEdit.baseUrl || '');
      setApiKey(modelToEdit.apiKey || '');
      setIsActive(modelToEdit.isActive);
      setIsPrimary(modelToEdit.isPrimary);
      setIsFallback(modelToEdit.isFallback);
      setFallbackOrder(modelToEdit.fallbackOrder || 1);
      setTemperature(modelToEdit.temperature ?? 0.1);
      setTopP(modelToEdit.topP ?? 0.95);
      setMaxTokens(modelToEdit.maxTokens ?? 4096);
      setSystemInstruction(modelToEdit.systemInstruction || '');
      setMaxRpm(modelToEdit.maxRpm || 0);
      setMaxRpd(modelToEdit.maxRpd || 0);
      setSupportsTools(
        modelToEdit.supportsTools !== undefined
          ? modelToEdit.supportsTools
          : !modelToEdit.modelId.toLowerCase().includes('deepseek-r1') &&
            !modelToEdit.modelId.toLowerCase().includes('coder')
      );
    } else {
      setName('Gemini 3.8 Flash');
      setProvider('gemini');
      setModelId('gemini-3.8-flash');
      setIsCustomGeminiModel(false);
      setBaseUrl('');
      setApiKey('');
      setIsActive(true);
      setIsPrimary(false);
      setIsFallback(true);
      setFallbackOrder(1);
      setTemperature(0.1);
      setTopP(0.95);
      setMaxTokens(4096);
      setSystemInstruction('');
      setMaxRpm(60);
      setMaxRpd(0);
      setSupportsTools(true);
    }
    setTestResult(null);
    setSaveValidationWarning(null);
    setOnlineModels([]);
  }, [modelToEdit, isOpen]);

  const handleProviderChange = (newProvider: AiProviderType) => {
    setProvider(newProvider);
    setSaveValidationWarning(null);
    setOnlineModels([]);
    if (!modelToEdit) {
      if (newProvider === 'gemini') {
        setName('Gemini 3.8 Flash');
        setModelId('gemini-3.8-flash');
        setIsCustomGeminiModel(false);
        setBaseUrl('');
        setMaxRpm(60);
        setMaxTokens(8192);
      } else if (newProvider === 'ollama') {
        setName('Ollama Local (Llama 3.2)');
        setModelId('llama3.2:latest');
        setBaseUrl('http://localhost:11434');
        setMaxRpm(0);
        setMaxTokens(4096);
      } else if (newProvider === 'openrouter') {
        setName('Claude 3.5 Sonnet (OpenRouter)');
        setModelId('anthropic/claude-3.5-sonnet');
        setBaseUrl('https://openrouter.ai/api/v1');
        setMaxRpm(100);
        setMaxTokens(4096);
      } else if (newProvider === 'openai') {
        setName('GPT-4o Mini');
        setModelId('gpt-4o-mini');
        setBaseUrl('https://api.openai.com/v1');
        setMaxRpm(100);
        setMaxTokens(4096);
      } else if (newProvider === 'anthropic') {
        setName('Claude 3.5 Haiku');
        setModelId('claude-3-5-haiku-20241022');
        setBaseUrl('https://api.anthropic.com/v1');
        setMaxRpm(60);
        setMaxTokens(4096);
      }
    }
  };

  const handleGeminiModelSelect = (selectedId: string) => {
    setSaveValidationWarning(null);
    if (selectedId === 'custom') {
      setIsCustomGeminiModel(true);
      setModelId('');
    } else {
      setIsCustomGeminiModel(false);
      setModelId(selectedId);
      if (!modelToEdit) {
        const found = GEMINI_MODELS.find((m) => m.id === selectedId) || onlineModels.find((m) => m.id === selectedId);
        if (found) {
          setName(found.name.split(' (')[0]);
        }
      }
    }
  };

  const handleFetchOnlineModels = async () => {
    setIsFetchingModels(true);
    setSaveValidationWarning(null);
    try {
      const result = await aiConnectionTester.fetchProviderModels(provider, apiKey, baseUrl);
      setIsFetchingModels(false);
      if (result.success && result.models.length > 0) {
        setOnlineModels(result.models);
        toast.success(t('toasts.discoveredModels', 'Discovered {{count}} online models from {{provider}}', { count: result.models.length, provider: provider.toUpperCase() }));
      } else {
        toast.error(result.error || t('toasts.couldNotFetchModels', 'Could not fetch live models from {{provider}}.', { provider }));
      }
    } catch (err: any) {
      setIsFetchingModels(false);
      toast.error(t('toasts.queryProviderError', 'Error querying provider: {{error}}', { error: err.message }));
    }
  };

  const handleTestConnection = async () => {
    if (!modelId) {
      toast.error(t('toasts.specifyModelId', 'Specify Model ID before testing.'));
      return;
    }

    setIsTesting(true);
    setTestResult(null);
    setSaveValidationWarning(null);

    const tempConfig: AiModelConfig = {
      id: modelToEdit?.id || 'temp-test',
      name: name || 'Test Model',
      provider,
      modelId,
      baseUrl: baseUrl || undefined,
      apiKey: apiKey || undefined,
      isActive: true,
      isPrimary: false,
      isFallback: false,
      temperature,
      topP,
      maxTokens,
      maxRpm,
      maxRpd,
    };

    const res = await aiConnectionTester.testModelConnection(tempConfig);
    setTestResult(res);
    setIsTesting(false);

    if (res.success) {
      toast.success(res.details || t('toasts.connectionVerified', 'Connection verified successfully!'));
    } else {
      toast.error(res.error || t('toasts.modelConnectionFailed', '{{name}}: {{error}}', { name: tempConfig.name, error: 'Connection failed.' }));
    }
  };

  const executeSave = (pingResult?: ConnectionTestResult) => {
    onSave(
      {
        name: name.trim(),
        provider,
        modelId: modelId.trim(),
        baseUrl: baseUrl.trim() || undefined,
        apiKey: apiKey.trim() || undefined,
        isActive,
        isPrimary,
        isFallback,
        fallbackOrder: Number(fallbackOrder) || 1,
        temperature: Number(temperature),
        topP: Number(topP),
        maxTokens: Number(maxTokens),
        systemInstruction: systemInstruction.trim() || undefined,
        maxRpm: Number(maxRpm) || 0,
        maxRpd: Number(maxRpd) || 0,
        lastPingStatus: pingResult ? pingResult.status : undefined,
        lastPingLatencyMs: pingResult?.latencyMs,
        lastPingMessage: pingResult?.details || pingResult?.error,
        lastPingAt: Date.now(),
        supportsTools: Boolean(supportsTools),
      },
      modelToEdit?.id
    );

    toast.success(modelToEdit ? t('toasts.modelConfigUpdated', 'Model configuration updated.') : t('toasts.modelConfiguredSuccess', 'New model configured successfully.'));
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      toast.error(t('toasts.friendlyNameRequired', 'Friendly name is required.'));
      return;
    }
    if (!modelId.trim()) {
      toast.error(t('toasts.modelIdRequired', 'Model ID is required.'));
      return;
    }

    // If warning was already shown and user clicks Save again, proceed anyway
    if (saveValidationWarning) {
      executeSave();
      return;
    }

    // Validation layer: perform ping test against chosen model before saving
    setIsValidatingSave(true);
    const tempConfig: AiModelConfig = {
      id: modelToEdit?.id || 'temp-save-test',
      name: name.trim(),
      provider,
      modelId: modelId.trim(),
      baseUrl: baseUrl.trim() || undefined,
      apiKey: apiKey.trim() || undefined,
      isActive: true,
      isPrimary: false,
      isFallback: false,
      temperature,
      topP,
      maxTokens,
      maxRpm,
      maxRpd,
    };

    const res = await aiConnectionTester.testModelConnection(tempConfig);
    setIsValidatingSave(false);

    if (res.success) {
      executeSave(res);
    } else {
      setSaveValidationWarning({
        message: res.error || 'The model ping test failed.',
        status: res.status,
      });
      toast.error(t('toasts.validationTestFailed', 'Validation test failed: model may be deprecated or unreachable.'));
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm overflow-y-auto">
      <div className="relative w-full max-w-2xl bg-surface border border-line rounded-xl shadow-2xl overflow-hidden my-8">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-line bg-surface">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-accent/10 border border-accent/25 rounded-lg text-accent">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-fg tracking-tight">
                {modelToEdit ? t('ai.settings.modal.editTitle', 'Edit AI Model') : t('ai.settings.modal.addTitle', 'Configure New AI Model')}
              </h2>
              <p className="text-xs text-fg-muted">
                {t('ai.modelModal.subtitle', 'Configure provider endpoint, credentials, api key and inference metrics')}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-fg-muted hover:text-fg rounded-lg hover:bg-line/60 transition cursor-pointer"
            aria-label={t('common.close', 'Close')}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Form */}
        <form onSubmit={handleSubmit} className="p-6 space-y-6 max-h-[75vh] overflow-y-auto bg-canvas">
          {/* Section 1: Provider & Identification */}
          <div className="space-y-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-accent flex items-center gap-2 font-mono">
              <Server className="w-4 h-4" /> {t('ai.modelModal.section1Title', '1. Provider & Identification')}
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-fg mb-1.5">
                  {t('ai.settings.modal.serviceProvider', 'Service Provider')} *
                </label>
                <select
                  value={provider}
                  onChange={(e) => handleProviderChange(e.target.value as AiProviderType)}
                  className="w-full bg-surface border border-line rounded-lg px-3 py-2 text-xs text-fg focus:outline-none focus:border-accent"
                >
                  <option value="gemini">{t('ai.modelModal.providers.gemini', 'Google Gemini (Official / Flash / Pro)')}</option>
                  <option value="ollama">{t('ai.modelModal.providers.ollama', 'Ollama (Local / 100% Private)')}</option>
                  <option value="openrouter">{t('ai.modelModal.providers.openrouter', 'OpenRouter (Multi-Provider Cloud)')}</option>
                  <option value="openai">{t('ai.modelModal.providers.openai', 'OpenAI (Official)')}</option>
                  <option value="anthropic">{t('ai.modelModal.providers.anthropic', 'Anthropic (Claude)')}</option>
                  <option value="custom">{t('ai.modelModal.providers.custom', 'Custom Endpoint (OpenAI Compatible)')}</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-fg mb-1.5">
                  {t('ai.modelModal.friendlyName', 'Friendly Model Name')} *
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={t('ai.modelModal.namePlaceholder', 'e.g. Gemini 2.5 Flash')}
                  className="w-full bg-surface border border-line rounded-lg px-3 py-2 text-xs text-fg focus:outline-none focus:border-accent"
                  required
                />
              </div>
            </div>

            {/* Google Gemini / Provider Model Selector */}
            {provider === 'gemini' ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-medium text-fg">
                    {t('ai.modelModal.selectGeminiModel', 'Select Google Gemini Model')} *
                  </label>
                  <button
                    type="button"
                    onClick={handleFetchOnlineModels}
                    disabled={isFetchingModels}
                    className="flex items-center gap-1.5 text-xs text-accent hover:text-accent/80 transition cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isFetchingModels ? 'animate-spin' : ''}`} />
                    <span>{isFetchingModels ? t('ai.modelModal.fetchingOnline', 'Fetching Online...') : t('ai.modelModal.fetchLiveModels', 'Fetch Live Models Online')}</span>
                  </button>
                </div>

                <select
                  value={isCustomGeminiModel ? 'custom' : modelId}
                  onChange={(e) => handleGeminiModelSelect(e.target.value)}
                  className="w-full bg-surface border border-line rounded-lg px-3 py-2 text-xs text-fg focus:outline-none focus:border-accent font-mono"
                >
                  {onlineModels.length > 0 ? (
                    <>
                      <optgroup label={t('ai.modelModal.discoveredFromGoogle', 'Discovered Live Models from Google')}>
                        {onlineModels.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name} {m.isRecommended ? `★ ${t('ai.modelModal.recommended', 'Recommended')}` : ''}
                          </option>
                        ))}
                      </optgroup>
                      <optgroup label={t('ai.modelModal.customOption', 'Custom Option')}>
                        <option value="custom">{t('ai.modelModal.otherCustomModel', 'Other / Enter Custom Model ID...')}</option>
                      </optgroup>
                    </>
                  ) : (
                    GEMINI_MODELS.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.id === 'custom' ? t('ai.modelModal.otherCustomModel', m.name) : m.name}
                      </option>
                    ))
                  )}
                </select>

                {onlineModels.length > 0 && (
                  <span className="text-[10px] text-success block flex items-center gap-1">
                    <Cloud className="w-3 h-3" />
                    {t('ai.modelModal.syncedGeminiModels', 'Synced {{count}} active models directly from Google Gemini API.', { count: onlineModels.length })}
                  </span>
                )}

                {isCustomGeminiModel && (
                  <div className="pt-2">
                    <label className="block text-xs font-medium text-fg-muted mb-1">
                      {t('ai.modelModal.enterCustomGeminiId', 'Enter Google Gemini Model ID:')}
                    </label>
                    <input
                      type="text"
                      value={modelId}
                      onChange={(e) => setModelId(e.target.value)}
                      placeholder={t('ai.modelModal.customGeminiPlaceholder', 'e.g. gemini-3.8-flash, gemini-flash-latest, gemini-3.1-pro-preview')}
                      className="w-full bg-surface border border-line rounded-lg px-3 py-2 text-xs text-fg focus:outline-none focus:border-accent font-mono"
                      required
                    />
                  </div>
                )}
              </div>
            ) : (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-medium text-fg">
                    {t('ai.modelModal.modelIdApiLabel', 'Model ID / API Identifier')} *
                  </label>
                  {(provider === 'ollama' || provider === 'openai' || provider === 'openrouter') && (
                    <button
                      type="button"
                      onClick={handleFetchOnlineModels}
                      disabled={isFetchingModels}
                      className="flex items-center gap-1.5 text-xs text-accent hover:text-accent/80 transition cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${isFetchingModels ? 'animate-spin' : ''}`} />
                      <span>{isFetchingModels ? t('ai.modelModal.fetching', 'Fetching...') : t('ai.modelModal.queryAvailableModels', 'Query Available Models')}</span>
                    </button>
                  )}
                </div>

                {onlineModels.length > 0 ? (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] text-fg-muted">
                        {t('ai.modelModal.discoveredCount', 'Discovered Models ({{filtered}} of {{total}})', {
                          filtered: onlineModels.filter((m) => !filterToolsOnly || m.supportsTools !== false).length,
                          total: onlineModels.length,
                        })}
                      </span>
                      <label className="flex items-center gap-1.5 text-[11px] text-fg-muted hover:text-fg cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={filterToolsOnly}
                          onChange={(e) => setFilterToolsOnly(e.target.checked)}
                          className="w-3.5 h-3.5 rounded border-line text-accent focus:ring-accent"
                        />
                        <span>{t('ai.modelModal.filterToolsOnly', 'Filter: Tools only')}</span>
                      </label>
                    </div>

                    <select
                      value={modelId}
                      onChange={(e) => {
                        const selected = e.target.value;
                        setModelId(selected);
                        const found = onlineModels.find((m) => m.id === selected);
                        if (found) {
                          if (!modelToEdit) setName(found.displayName || found.name);
                          if (found.supportsTools !== undefined) {
                            setSupportsTools(found.supportsTools);
                          }
                        }
                      }}
                      className="w-full bg-surface border border-line rounded-lg px-3 py-2 text-xs text-fg focus:outline-none focus:border-accent font-mono"
                    >
                      <option value="" disabled>{t('ai.modelModal.selectModelFromProvider', 'Select model from provider...')}</option>
                      {onlineModels
                        .filter((m) => !filterToolsOnly || m.supportsTools !== false)
                        .map((m) => {
                          const toolBadge = m.supportsTools ? '⚙️ [TOOLS]' : '[NO TOOLS]';
                          const paramBadge = m.parameterSize ? ` [${m.parameterSize}]` : '';
                          return (
                            <option key={m.id} value={m.id}>
                              {m.name} {toolBadge}{paramBadge}
                            </option>
                          );
                        })}
                    </select>

                    {onlineModels.filter((m) => !filterToolsOnly || m.supportsTools !== false).length === 0 && (
                      <p className="text-[11px] text-warning">
                        {t('ai.modelModal.noToolsMatchFilter', 'No models matching "Tools only" filter. Uncheck the filter to view all models.')}
                      </p>
                    )}
                  </div>
                ) : (
                  <input
                    type="text"
                    value={modelId}
                    onChange={(e) => setModelId(e.target.value)}
                    placeholder={t('ai.modelModal.modelIdPlaceholder', 'e.g. llama3.2:latest, anthropic/claude-3.5-sonnet, gpt-4o-mini')}
                    className="w-full bg-surface border border-line rounded-lg px-3 py-2 text-xs text-fg focus:outline-none focus:border-accent font-mono"
                    required
                  />
                )}

                {/* Quick Presets & Tool Compatibility Hints for Ollama */}
                {provider === 'ollama' && (
                  <div className="mt-2 space-y-2">
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      <span className="text-fg-muted">{t('ai.modelModal.quickPresetsLabel', 'Quick presets with Tool Calling support:')}</span>
                      <button
                        type="button"
                        onClick={() => {
                          setModelId('gpt-oss:20b');
                          if (!modelToEdit) setName('GPT-OSS 20B');
                          setSupportsTools(true);
                        }}
                        className="px-2 py-0.5 rounded bg-elevated hover:bg-elevated-hover text-success border border-success/30 font-mono transition cursor-pointer font-bold"
                      >
                        gpt-oss:20b
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setModelId('qwen2.5:7b');
                          if (!modelToEdit) setName('Qwen 2.5 7B (Instruct)');
                          setSupportsTools(true);
                        }}
                        className="px-2 py-0.5 rounded bg-elevated hover:bg-elevated-hover text-success border border-success/30 font-mono transition cursor-pointer"
                      >
                        qwen2.5:7b
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setModelId('llama3.1:8b');
                          if (!modelToEdit) setName('Llama 3.1 8B (Instruct)');
                          setSupportsTools(true);
                        }}
                        className="px-2 py-0.5 rounded bg-elevated hover:bg-elevated-hover text-success border border-success/30 font-mono transition cursor-pointer"
                      >
                        llama3.1:8b
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setModelId('mistral-nemo:12b');
                          if (!modelToEdit) setName('Mistral Nemo 12B');
                          setSupportsTools(true);
                        }}
                        className="px-2 py-0.5 rounded bg-elevated hover:bg-elevated-hover text-success border border-success/30 font-mono transition cursor-pointer"
                      >
                        mistral-nemo:12b
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setModelId('llama3.2:3b');
                          if (!modelToEdit) setName('Llama 3.2 3B');
                          setSupportsTools(true);
                        }}
                        className="px-2 py-0.5 rounded bg-elevated hover:bg-elevated-hover text-success border border-success/30 font-mono transition cursor-pointer"
                      >
                        llama3.2:3b
                      </button>
                    </div>

                    {(modelId.toLowerCase().includes('deepseek-r1') ||
                      modelId.toLowerCase().includes('deepseek_r1') ||
                      modelId.toLowerCase().includes('coder')) && (
                      <div className="p-2.5 rounded-lg bg-warning/10 border border-warning/30 text-fg text-[11px] leading-relaxed flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 text-warning shrink-0 mt-0.5" />
                        <div>
                          <span className="font-semibold text-warning">{t('ai.modelModal.toolCallingNoticeTitle', 'Tool Calling Compatibility Notice:')}</span>{' '}
                          {t('ai.modelModal.toolCallingNoticeDesc', 'Pure reasoning models (like DeepSeek-R1) and dedicated coder models lack standard function calling templates in Ollama. PIKA will protect trading operations by guarding against unverified portfolio figures. For real-time exchange audits, select an instruct model with tool support like')}{' '}
                          <span className="font-mono text-fg">gpt-oss:20b</span>, <span className="font-mono text-fg">qwen2.5:7b</span>, <span className="font-mono text-fg">llama3.1:8b</span>.
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Section 2: Network, Credentials & API Key */}
          <div className="space-y-4 pt-2 border-t border-line">
            <h3 className="text-xs font-bold uppercase tracking-wider text-success flex items-center gap-2 font-mono">
              <Key className="w-4 h-4" /> {t('ai.modelModal.section2Title', '2. Connectivity & API Key')}
            </h3>

            {(provider === 'ollama' || provider === 'openrouter' || provider === 'custom') && (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-medium text-fg">
                    {t('ai.modelModal.baseUrlEndpoint', 'Base URL / Endpoint')} {provider === 'ollama' && `(${t('ai.modelModal.defaultOllamaUrl', 'Default: http://localhost:11434')})`}
                  </label>
                  {(provider === 'ollama' || provider === 'custom') && (
                    <button
                      type="button"
                      onClick={() => {
                        const trimmedUrl = baseUrl.trim();
                        if (!trimmedUrl) {
                          toast.error(t('toasts.enterValidUrl', 'Please enter a valid URL.'));
                          return;
                        }
                        if (modelToEdit?.id) {
                          useAiSettingsStore.getState().updateModel(modelToEdit.id, {
                            baseUrl: trimmedUrl,
                          });
                          toast.success(t('toasts.endpointSaved', 'Endpoint saved: {{url}}', { url: trimmedUrl }));
                        } else {
                          toast.success(t('toasts.endpointSetWillApply', 'Endpoint set to {{url}}. Will apply on save.', { url: trimmedUrl }));
                        }
                      }}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium bg-elevated hover:bg-elevated-hover text-fg hover:text-fg border border-line hover:border-line-strong transition cursor-pointer"
                      title={t('ai.modelModal.tooltips.quickSaveUrl', 'Quick save endpoint URL without re-saving all form fields')}
                    >
                      <Save className="w-3 h-3 text-accent" />
                      <span>{t('ai.modelModal.saveEndpoint', 'Save Endpoint')}</span>
                    </button>
                  )}
                </div>
                <input
                  type="text"
                  value={baseUrl}
                  onChange={(e) => setBaseUrl(e.target.value)}
                  placeholder={provider === 'ollama' ? 'http://localhost:11434 (or http://192.168.1.X:11434)' : 'http://localhost:11434'}
                  className="w-full bg-surface border border-line rounded-lg px-3 py-2 text-xs text-fg focus:outline-none focus:border-accent font-mono"
                />
                <span className="text-[10px] text-fg-muted mt-1 block">
                  {provider === 'ollama'
                    ? t('ai.modelModal.ollamaUrlHint', 'Tip: You can use a local IP like http://192.168.1.50:11434. Click "Save Endpoint" to update immediately.')
                    : t('ai.modelModal.customUrlHint', 'Custom endpoint URL for local or remote model execution.')}
                </span>
              </div>
            )}

            {/* API Key field for all providers (including Google Gemini) except local Ollama */}
            {provider !== 'ollama' && (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-medium text-fg">
                    {provider === 'gemini'
                      ? t('ai.modelModal.geminiKeyOptional', 'Google Gemini API Key (Optional)')
                      : t('ai.modelModal.apiKeyLocal', 'API Key (Stored locally)')}
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowApiKey(!showApiKey)}
                    className="text-xs text-accent hover:underline cursor-pointer"
                  >
                    {showApiKey ? t('common.hide', 'Hide') : t('common.show', 'Show')}
                  </button>
                </div>
                <input
                  type={showApiKey ? 'text' : 'password'}
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder={
                    provider === 'gemini'
                      ? t('ai.modelModal.geminiKeyPlaceholder', 'Leave blank to use Server Proxy or enter your own AI Studio API Key...')
                      : 'sk-...'
                  }
                  className="w-full bg-surface border border-line rounded-lg px-3 py-2 text-xs text-fg focus:outline-none focus:border-accent font-mono"
                />
                <span className="text-[10px] text-fg-muted mt-1 block">
                  {provider === 'gemini'
                    ? t('ai.modelModal.geminiKeyHint', 'If left blank, the app will automatically use the built-in server proxy key. Provide your own key to use your individual quota.')
                    : t('ai.modelModal.localKeyHint', 'Your API key is saved locally in your browser with secure storage.')}
                </span>
              </div>
            )}

            {/* Role toggles: Active, Primary, Fallback */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 p-3 bg-surface border border-line rounded-lg">
              <label className="flex items-center gap-2.5 text-xs text-fg cursor-pointer">
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                  className="w-4 h-4 rounded border-line text-accent focus:ring-accent"
                />
                <span className="font-medium text-fg">{t('ai.modelModal.activeModel', 'Active Model')}</span>
              </label>

              <label className="flex items-center gap-2.5 text-xs text-fg cursor-pointer">
                <input
                  type="checkbox"
                  checked={isPrimary}
                  onChange={(e) => {
                    setIsPrimary(e.target.checked);
                    if (e.target.checked) setIsFallback(false);
                  }}
                  className="w-4 h-4 rounded border-line text-warning focus:ring-warning"
                />
                <span className="font-medium text-warning">{t('ai.modelModal.primaryModel', 'Primary Model')}</span>
              </label>

              <label className="flex items-center gap-2.5 text-xs text-fg cursor-pointer">
                <input
                  type="checkbox"
                  checked={isFallback}
                  onChange={(e) => {
                    setIsFallback(e.target.checked);
                    if (e.target.checked) setIsPrimary(false);
                  }}
                  className="w-4 h-4 rounded border-line text-tone-cyan focus:ring-tone-cyan"
                />
                <span className="font-medium text-tone-cyan">{t('ai.modelModal.contingencyFallback', 'Contingency (Fallback)')}</span>
              </label>
            </div>

            {/* Tool Calling / Function Calling capability toggle */}
            <div className="p-3.5 bg-surface border border-line rounded-xl flex items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-fg">{t('ai.modelModal.toolCallingTitle', 'Tool Calling Support (Function Calling)')}</span>
                  {supportsTools ? (
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-success/15 text-success border border-success/30">
                      {t('ai.modelModal.toolCallingEnabledBadge', 'ENABLED (TOOL CALLING READY)')}
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-warning/15 text-warning border border-warning/30">
                      {t('ai.modelModal.toolCallingDisabledBadge', 'DISABLED (NO TOOLS AUDIT)')}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-fg-muted leading-relaxed">
                  {t('ai.modelModal.toolCallingDesc', 'Allows the model to invoke exchange tools to inspect real balances, open positions, funding fees, and order status. When disabled, queries requiring live exchange data are protected against fabricated numbers.')}
                </p>
              </div>

              <label className="flex items-center gap-2 cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  checked={supportsTools}
                  onChange={(e) => setSupportsTools(e.target.checked)}
                  className="w-4 h-4 rounded border-line text-accent focus:ring-accent"
                />
                <span className="text-xs font-mono text-fg">{supportsTools ? t('ai.modelModal.enabled', 'Enabled') : t('ai.modelModal.disabled', 'Disabled')}</span>
              </label>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-fg mb-1">
                  {t('ai.modelModal.rpmLimit', 'RPM Limit (Req/Min)')}
                </label>
                <input
                  type="number"
                  min="0"
                  value={maxRpm}
                  onChange={(e) => setMaxRpm(parseInt(e.target.value) || 0)}
                  placeholder={`0 = ${t('common.unlimited', 'Unlimited')}`}
                  className="w-full bg-surface border border-line rounded-lg px-3 py-1.5 text-xs text-fg focus:outline-none focus:border-accent"
                />
                <span className="text-[10px] text-fg-muted">{t('ai.modelModal.zeroForUnlimited', '0 for unlimited')}</span>
              </div>
              <div>
                <label className="block text-xs font-medium text-fg mb-1">
                  {t('ai.modelModal.rpdLimit', 'RPD Limit (Req/Day)')}
                </label>
                <input
                  type="number"
                  min="0"
                  value={maxRpd}
                  onChange={(e) => setMaxRpd(parseInt(e.target.value) || 0)}
                  placeholder={`0 = ${t('common.unlimited', 'Unlimited')}`}
                  className="w-full bg-surface border border-line rounded-lg px-3 py-1.5 text-xs text-fg focus:outline-none focus:border-accent"
                />
                <span className="text-[10px] text-fg-muted">{t('ai.modelModal.zeroForUnlimited', '0 for unlimited')}</span>
              </div>
            </div>
          </div>

          {/* Section 3: Inference Parameters */}
          <div className="space-y-4 pt-2 border-t border-line">
            <h3 className="text-xs font-bold uppercase tracking-wider text-warning flex items-center gap-2 font-mono">
              <Sliders className="w-4 h-4" /> {t('ai.modelModal.section3Title', '3. Inference Parameters')}
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <div className="flex justify-between text-xs text-fg mb-1">
                  <span>{t('ai.settings.modal.temperature', 'Temperature')}</span>
                  <span className="font-mono text-accent">{temperature.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.05"
                  value={temperature}
                  onChange={(e) => setTemperature(parseFloat(e.target.value))}
                  className="w-full accent-accent cursor-pointer"
                />
                <span className="text-[10px] text-fg-muted">{t('ai.modelModal.tempPrecisionHint', '0.10 for mathematical precision')}</span>
              </div>

              <div>
                <div className="flex justify-between text-xs text-fg mb-1">
                  <span>Top P</span>
                  <span className="font-mono text-accent">{topP.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min="0.1"
                  max="1"
                  step="0.05"
                  value={topP}
                  onChange={(e) => setTopP(parseFloat(e.target.value))}
                  className="w-full accent-accent cursor-pointer"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-fg mb-1">
                  {t('ai.modelModal.maxResponseTokens', 'Max Response Tokens')}
                </label>
                <input
                  type="number"
                  min="256"
                  max="16384"
                  step="256"
                  value={maxTokens}
                  onChange={(e) => setMaxTokens(parseInt(e.target.value) || 4096)}
                  className="w-full bg-surface border border-line rounded-lg px-3 py-1.5 text-xs text-fg focus:outline-none focus:border-accent"
                />
              </div>
            </div>
          </div>

          {/* Save Validation Warning Banner */}
          {saveValidationWarning && (
            <div className="p-3.5 rounded-lg border bg-warning/10 border-warning/30 text-xs text-fg space-y-2">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-warning shrink-0 mt-0.5" />
                <div className="flex-1">
                  <div className="font-bold text-warning">
                    {t('ai.modelModal.validationWarningTitle', 'Model Reachability / Validation Warning')}
                  </div>
                  <div className="text-[11px] text-fg mt-0.5">
                    {saveValidationWarning.message}
                  </div>
                  <div className="text-[10px] text-fg-muted mt-1">
                    {t('ai.modelModal.validationWarningDesc', 'This model may be deprecated, not yet activated in your account tier, or unreachable. You may still save it, but requests will fail unless automatic fallback is enabled.')}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-1 border-t border-warning/20">
                <button
                  type="button"
                  onClick={() => setSaveValidationWarning(null)}
                  className="px-2.5 py-1 text-[11px] text-fg-muted hover:text-fg transition"
                >
                  {t('ai.modelModal.adjustModel', 'Adjust Model')}
                </button>
                <button
                  type="button"
                  onClick={() => executeSave()}
                  className="px-3 py-1 bg-warning/20 hover:bg-warning/30 text-warning border border-warning/40 rounded text-[11px] font-semibold transition"
                >
                  {t('ai.modelModal.saveAnyway', 'Save Model Anyway')}
                </button>
              </div>
            </div>
          )}

          {/* Connection Test Output Badge */}
          {testResult && !saveValidationWarning && (
            <div
              className={`p-3 rounded-lg border text-xs flex items-start gap-2.5 ${
                testResult.success
                  ? 'bg-success/10 border-success/30 text-success'
                  : 'bg-danger/10 border-danger/30 text-danger'
              }`}
            >
              {testResult.success ? (
                <ShieldCheck className="w-4 h-4 text-success shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-4 h-4 text-danger shrink-0 mt-0.5" />
              )}
              <div>
                <div className="font-bold">
                  {testResult.success ? t('ai.modelModal.connectionVerified', 'Connection Verified!') : t('ai.modelModal.connectionFailed', 'Connection Failed:')}
                </div>
                <div>{testResult.details || testResult.error}</div>
                <div className="text-[10px] text-fg-muted mt-0.5">
                  {t('ai.modelModal.latencyLabel', 'Latency: {{ms}}ms', { ms: testResult.latencyMs })}
                </div>
              </div>
            </div>
          )}

          {/* Form Actions Footer */}
          <div className="flex items-center justify-between pt-4 border-t border-line">
            <button
              type="button"
              onClick={handleTestConnection}
              disabled={isTesting || isValidatingSave}
              className="px-3.5 py-2 bg-surface hover:bg-elevated text-fg border border-line rounded-lg text-xs font-medium transition flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
            >
              {isTesting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5 text-accent" />}
              {isTesting ? t('common.testing', 'Testing...') : t('ai.settings.models.testBtn', 'Test Connection')}
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                disabled={isValidatingSave}
                className="px-4 py-2 text-xs font-medium text-fg-muted hover:text-fg rounded-lg transition cursor-pointer"
              >
                {t('common.cancel', 'Cancel')}
              </button>
              <button
                type="submit"
                disabled={isValidatingSave}
                className={`px-5 py-2 rounded-lg text-xs font-semibold shadow-md transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${
                  saveValidationWarning
                    ? 'bg-warning hover:bg-warning/90 text-white'
                    : 'bg-accent hover:bg-accent-hover text-white'
                }`}
              >
                {isValidatingSave ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Check className="w-3.5 h-3.5" />
                )}
                {isValidatingSave ? t('common.validating', 'Validating Ping...') : saveValidationWarning ? t('ai.settings.modal.proceedAnyway', 'Proceed Anyway & Save') : t('ai.settings.modal.saveBtn', 'Save Model')}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
