/**
 * AI services the app can talk to. All of them speak the OpenAI-compatible
 * chat-completions API with tool calls; only the address, key and model differ.
 * Model ids change often: the lists are suggestions, any id can be typed in.
 * `visionModel` reads attached images (the tutor model itself only gets text);
 * empty means none is known for that service, and the learner can fill one in.
 */
export const PROVIDERS = [
  {
    id: 'deepseek',
    site: 'https://platform.deepseek.com/',
    docs: 'https://api-docs.deepseek.com/zh-cn/',
    pricing: 'https://api-docs.deepseek.com/zh-cn/quick_start/pricing/',
    guide: {
      zh: '登录 DeepSeek 开放平台，进入 API Keys，点「创建 API key」，名称可填“学习天赋树”。',
      en: 'Sign in to DeepSeek Platform, open API Keys, create a key and name it Talent Tree.',
    },
    name: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com',
    models: ['deepseek-flash', 'deepseek-v4-pro'],
    keyUrl: 'https://platform.deepseek.com/api_keys',
    visionModel: 'deepseek-v4-flash-vision-exp',
  },
  {
    id: 'qwen',
    site: 'https://bailian.console.aliyun.com/',
    docs: 'https://help.aliyun.com/zh/model-studio/get-api-key',
    pricing: 'https://help.aliyun.com/zh/model-studio/model-pricing',
    guide: {
      zh: '登录阿里云百炼，选华北 2（北京）和业务空间，开通模型服务并创建 API Key。其他地域需同时更换服务地址和密钥。',
      en: 'In Model Studio choose China (Beijing), select your workspace, activate model service and create a key. Other regions need a matching URL and key.',
    },
    name: { zh: '通义千问（阿里云百炼）', en: 'Qwen (Alibaba Cloud Model Studio)' },
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    models: ['qwen-plus', 'qwen-max', 'qwen3.8-max'],
    keyUrl: 'https://bailian.console.aliyun.com/cn-beijing/model/settings/api-key',
    visionModel: 'qwen3-vl-plus',
  },
  {
    id: 'glm',
    site: 'https://bigmodel.cn/',
    docs: 'https://docs.bigmodel.cn/cn/guide/start/quick-start',
    pricing: 'https://docs.bigmodel.cn/cn/guide/start/pricing',
    guide: {
      zh: '登录智谱开放平台，在个人中心的 API Keys 下创建「模型标准 API」密钥。编程套餐的专用密钥不能混用。',
      en: 'Open API Keys in your BigModel account. Create a standard model API key. Coding plan keys are separate.',
    },
    name: { zh: '智谱 GLM', en: 'Zhipu GLM' },
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    models: ['glm-5.1', 'glm-5'],
    keyUrl: 'https://bigmodel.cn/usercenter/proj-mgmt/apikeys',
    visionModel: '',
  },
  {
    id: 'kimi',
    site: 'https://platform.kimi.com/',
    docs: 'https://platform.kimi.com/docs/get-api-key',
    pricing: 'https://platform.kimi.com/docs/pricing/chat',
    guide: {
      zh: '登录 Kimi 开放平台，进入控制台的 API Keys，创建新密钥。请在开放平台确认可用额度。',
      en: 'Sign in to the Kimi developer console, open API Keys, create a key and check your API balance.',
    },
    name: { zh: 'Kimi（月之暗面）', en: 'Kimi (Moonshot AI)' },
    baseUrl: 'https://api.moonshot.cn/v1',
    models: ['kimi-k3'],
    keyUrl: 'https://platform.kimi.com/console/api-keys',
    visionModel: '',
  },
  {
    id: 'doubao',
    site: 'https://ark.volcengine.com/',
    docs: 'https://docs.volcengine.com/docs/ark/api-key?lang=zh',
    pricing: 'https://console.volcengine.com/ark/region:cn-beijing/docs/model-service-pricing',
    guide: {
      zh: '在火山方舟选北京和目标项目，进入 API Key 管理并创建密钥。确认已开通模型，若使用推理接入点，在「其他」里填写该项目的接入点 ID。',
      en: 'In Ark choose Beijing and your project, then create a key in API Key Management. Enable the model or enter its endpoint ID under Other.',
    },
    name: { zh: '豆包（火山方舟）', en: 'Doubao (Volcengine Ark)' },
    baseUrl: 'https://ark.cn-beijing.volces.com/api/v3',
    models: ['doubao-seed-1-8-251228'],
    keyUrl: 'https://ark.volcengine.com/region:cn-beijing/apiKey',
    visionModel: '',
  },
  {
    id: 'siliconflow',
    site: 'https://cloud.siliconflow.cn/',
    docs: 'https://docs.siliconflow.cn/docs/userguide/quickstart',
    pricing: 'https://www.siliconflow.cn/pricing',
    guide: {
      zh: '登录硅基流动，进入「API 密钥」并新建密钥。从模型广场复制完整模型名，保留斜杠前的厂商名。',
      en: 'Open SiliconFlow, select API Keys and create a key. Copy the full model ID including the provider prefix.',
    },
    name: { zh: '硅基流动', en: 'SiliconFlow' },
    baseUrl: 'https://api.siliconflow.cn/v1',
    models: ['deepseek-ai/DeepSeek-V3', 'Qwen/Qwen2.5-7B-Instruct'],
    keyUrl: 'https://cloud.siliconflow.cn/account/ak',
    visionModel: '',
  },
  {
    id: 'custom',
    name: { zh: '自定义兼容接口', en: 'Custom compatible API' },
    baseUrl: '',
    models: [],
    keyUrl: '',
    visionModel: '',
  },
]

export const DEFAULT_PROVIDER = 'deepseek'

export function providerById(id) {
  return PROVIDERS.find(p => p.id === id) ?? PROVIDERS[0]
}

export function providerName(provider, lang) {
  return typeof provider.name === 'string' ? provider.name : provider.name[lang] ?? provider.name.en
}

/** The address, key and model to use right now. */
export function activeAI(settings) {
  const preset = providerById(settings.provider)
  const own = settings.providers?.[preset.id] ?? {}
  return {
    provider: preset.id,
    apiKey: own.apiKey ?? '',
    baseUrl: own.baseUrl || preset.baseUrl,
    model: own.model || preset.models[0] || '',
    visionModel: own.visionModel || preset.visionModel || '',
  }
}

/** No credentials, query tokens, fragments or cleartext internet endpoints. */
export function checkedEndpoint(baseUrl) {
  const url = new URL(baseUrl)
  if (url.username || url.password || url.search || url.hash ||
      (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)))) {
    throw new Error('invalid endpoint')
  }
  return url.href.replace(/\/+$/, '')
}

export function destination(ai) {
  return ai.provider + '|' + checkedEndpoint(ai.baseUrl)
}
