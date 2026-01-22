# 🚩 Feature Flags do Statsig - ChatGPT Android V013

**Data**: 2026-01-20

---

## 1. 📊 Áreas de Feature Flags (m4.java)

A OpenAI organiza os feature flags em **áreas/layers**:

| Área | ID Statsig | Propósito |
|------|------------|-----------|
| `ChatgptSharing` | `chatgpt_sharing` | Partilha de conversas |
| `Auth` | `android_auth` | Autenticação |
| `GrowthByUser2` | `android_growth_by_user_2` | Experiment growth |
| `GrowthByUser3` | `android_growth_by_user_3` | Experiment growth |
| `Whisper` | `android_growth_whisper` | ASR Whisper |
| `Whisper2` | `android_growth_whisper_2` | ASR v2 |
| `Whisper3` | `android_growth_whisper_3` | ASR v3 |
| `VoiceTrainingPrompt` | `android_voice_training_prompt` | Voice training |
| `GrowthByDevice` | `android_growth_by_device` | Device experiments |
| `UpsellCopy` | `android_upsell_copy` | Upsell messages |
| `GracePeriod` | `chatgpt_subscription_grace_period` | Grace period |
| `MobileSubscriptionPlan` | `mobile_subscription_plan` | Subscription |
| `ChatGptSubscriptionPlan` | `chatgpt_subscription_plan` | Plans |
| `RateLimit` | `chatgpt_rate_limit_redesign` | Rate limiting UI |
| `AndroidRateLimit` | `android_rate_limit` | Rate limiting |
| `PhoneSignup` | `chatgpt_phone_signup_layer` | Phone signup |
| `AndroidVoice` | Unknown | Voice features |
| `AccountDisclosureScreen` | `android_account_disclosure_screen` | Account info |
| `QuickVideoCapture` | `android_quick_video_capture` | Video capture |
| `PhotoViewerSharing` | `android_photo_viewer_sharing` | Photo share |
| `ImageGenUpsell` | `android_image_gen_upsell` | DALL-E upsell |
| `ImagesHome` | `chatgpt_images_home` | Images tab |
| `ImagesPhotoBooth` | Unknown | Photo booth |
| `Voice` | `chatgpt_voice` | Voice mode |
| `ChatgptVoiceMsf` | `chatgpt-voice-msf` | Voice MSF |
| `Composer` | `android_composer` | Message composer |
| `Sidebar` | `android_sidebar` | Sidebar nav |
| `RetryLogic` | `android_retry_logic` | Retry handling |
| `ImageUpload` | `android_image_upload` | Image uploads |
| `DeadEnds` | `android_dead_ends` | Error recovery |
| `ShowAccentColors` | `chatgpt_themes` | Themes |
| **`Beacon`** | **`android_beacon`** | **Promotional beacons** |
| `LoginSignup` | `android_login_signup` | Login/Signup UI |
| `NativeAuthFlows` | `chatgpt_android_native_auth_flows` | Native auth |
| `DeepLink` | `android_deeplink` | Deep linking |
| `NativeAuthCredentials` | `chatgpt_android_native_auth_credentials` | Credentials |
| `TokenRefresh` | `android_token_refresh` | Token refresh |
| `StarterPrompts` | `chatgpt_starter_prompts` | Starter prompts |
| `StarterPromptsNoAuth` | `chatgpt_starter_prompts_anon` | Anon prompts |
| `AppStartupLatency` | `android_app_startup_latency` | Perf tracking |
| `BackToNewConversation` | `chatgpt_android_back_to_new_conversation` | Nav behavior |
| `AndroidOnboardingNotifications` | `android_onboarding_notifications` | Onboarding |
| `AndroidOnboardingInterestPicker` | `android_onboarding_interest_picker` | Interests |
| `ConversationNotifications` | `android_conversation_notifications` | Notifs |
| `CalpicoTopBarActions` | `chatgpt_android_calpico_top_bar_actions` | Top bar |
| `FreeTrial` | `chatgpt-free-trials-user-id` | Free trials |
| `AndroidGoFreeTrial` | `chatgpt_free_trial_no_auth` | Go trial |
| `NoAuthIterations` | `android_no_auth_iterations` | No-auth mode |
| `NoAuthIterationsV2` | `android_no_auth_iterations_v2` | No-auth v2 |
| `Networking` | `chatgpt_android_networking` | Network config |
| `SpiderwebFeedback` | `android_spiderweb_feedback` | Feedback |
| `NativeAuthPasswordless` | `native_auth_passwordless` | Passwordless |
| `SharingMultimodalLayer` | `chatgpt_sharing_multimodal` | Multimodal share |
| `ChatgptPulseMobileLayer` | `chatgpt_pulse_mobile_layer` | Pulse feature |
| `MessageImage` | `android_chatgpt_message_image` | Message images |
| `AppFeedback` | `chatgpt-in-app-user-feedback` | In-app feedback |
| `AndroidPinShortcut` | `android_pin_shortcut` | Pin shortcuts |
| `DisablePersonalizationInTempChats` | `chatgpt_disable_p13n_in_temp_chat` | Temp chat |

---

## 2. 🎚️ Feature Flags Individuais Descobertos

### Subscription/Monetization
| Flag | Default | Área |
|------|---------|------|
| `go_plan_enabled` | `true` | ChatGptSubscriptionPlan |
| `android_default_plan` | `""` | ChatGptSubscriptionPlan |
| `mobile_pricing_tabs` | `[]` | ChatGptSubscriptionPlan |
| `highlight_default_plan` | `false` | ChatGptSubscriptionPlan |
| `should_show_plus_1_month_free_nux_personal_user_android` | `false` | FreeTrial |
| `show_billing_failure_banner` | `false` | GracePeriod |

### Auth/Login
| Flag | Default | Área |
|------|---------|------|
| `enable_combined_login_or_signup_button` | `false` | NativeAuthFlows |
| `use_preauth_cookie` | `true` | NativeAuthFlows |
| `submit_password_automatically` | `false` | NativeAuthFlows |
| `start_native_flow_directly` | `false` | NativeAuthFlows |
| `continue_with_google_position_variant` | enum | NativeAuthFlows |
| `reset_passwordless_variant` | enum | NativeAuthPasswordless |
| `android_token_exchange_device_id_enabled` | `true` | Auth |

### UI/UX
| Flag | Default | Área |
|------|---------|------|
| `themes_enabled` | `false` | ShowAccentColors |
| `android_new_user_exp_active` | `false` | StarterPrompts |
| `localized_ask_chatgpt_placeholder` | `false` | NoAuthIterationsV2 |
| `mesh_gradient_reveal` | `true` | MessageImage |
| `larger_layout_enabled` | `false` | MessageImage |
| `models_in_composer_action_sheet` | `false` | Composer |
| `new_composer_tools_menu` | `false` | Composer |
| `collapse_sidebar_on_conversation_change` | `false` | BackToNewConversation |
| `file_upload_rate_limit_banner` | `false` | Composer |

### Voice
| Flag | Default | Área |
|------|---------|------|
| `show_prerecording_nux` | `false` | QuickVideoCapture |
| `max_video_record_duration_s` | `20` | QuickVideoCapture |
| `show_prerecording_nux_cooldown_from_record_hours` | `168` | QuickVideoCapture |
| `whisper_ux_variant` | enum | Whisper2 |

### Networking
| Flag | Default | Área |
|------|---------|------|
| `max_requests_per_host` | `5` | Networking |
| `retry_non_idempotent_conservative` | `false` | Networking |
| `android_resumable_stream_enabled` | `false` | DeadEnds |
| `android_resumable_stream_startup_enabled` | `false` | DeadEnds |
| `always_poll_dropped_connections` | `false` | DeadEnds |
| `conversation_request_retry_count` | `4` | DeadEnds |

### Retry/Rate Limit
| Flag | Default | Área |
|------|---------|------|
| `android_conversation_refresh_min_interval_seconds` | `30` | RetryLogic |
| `android_refresh_on_resume` | `false` | RetryLogic |
| `android_resend_unsent` | `false` | RetryLogic |
| `blocked_feature_aggregation_enabled` | `false` | AndroidRateLimit |
| `rate_limit_aggregation_on_response_enabled` | `false` | AndroidRateLimit |

### Sharing
| Flag | Default | Área |
|------|---------|------|
| `android_share_prompt_and_response_enabled` | `false` | ChatgptSharing |
| `image_share_conversation_button` | `false` | SharingMultimodalLayer |
| `image_share_minimal_endpoint` | `false` | SharingMultimodalLayer |

### Notifications
| Flag | Default | Área |
|------|---------|------|
| `conversation_background_notification_enabled_v2` | `false` | ConversationNotifications |
| `conversation_background_notification_delay_ms` | `3000` | ConversationNotifications |

### DeepLinks
| Flag | Default | Área |
|------|---------|------|
| `android_cold_start_deeplink_handling_enabled` | `false` | DeepLink |

### Growth/A-B Testing
| Flag | Default | Área |
|------|---------|------|
| `google_assistant_voice_shortcut_enabled` | `false` | GrowthByUser2 |
| `show_secondary_language_prompts` | `false` | - |
| `is_tatertot_enabled` | `false` | - |

---

## 3. 🎰 Como Funciona o Statsig

### Inicialização

```java
// yy/nc.java
Map attributes = Map.of(
    "client_type", "android",
    "version_code", buildVersion,
    "auth_status", isLoggedIn ? "logged_in" : "logged_out",
    "manufacturer", Build.MANUFACTURER,
    "device_tier", deviceTier
);

StatsigOptions options = new StatsigOptions(
    "https://ab.chatgpt.com/v1",  // API
    "https://ab.chatgpt.com/v1",  // Events
    ...
);
```

### Checking Flags

```java
// Pseudo-code baseado na análise
if (statsig.checkGate("go_plan_enabled", userContext)) {
    // Show Go plan
}

String variant = statsig.getExperiment("android_new_user_prompt_variant").get();
```

---

## 4. 🎯 Flags Relacionados a Ads/Monetization

Com base na análise, os flags mais relevantes para ads são:

| Flag/Área | Propósito Inferido |
|-----------|-------------------|
| `Beacon` (android_beacon) | Sistema de promotional beacons |
| `beacon_banner_cta` | CTA tracking para banners |
| `UpsellCopy` | Mensagens de upsell |
| `ImageGenUpsell` | Upsell para DALL-E |
| `FreeTrial` | Trials gratuitos |

> **Nota**: O flag específico de ads (`yy.z3.f74168i`) que encontramos anteriormente não está diretamente mapeado nesta lista. Pode ser um **dynamic config** do Statsig em vez de um gate estático.

---

## 5. 📈 Statsig Events

O SDK do Statsig envia eventos para:
- `https://ab.chatgpt.com/v1` (eventos de exposure)
- Métricas de inicialização
- Erros e timeouts

---

*Feature flags extraídos via análise estática do APK v1.2026.013*
