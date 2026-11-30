#include "llama.h"

#include <jni.h>
#include <array>
#include <chrono>
#include <memory>
#include <string>

namespace {
using Clock = std::chrono::steady_clock;
constexpr int max_prompt_tokens = 320;
constexpr int max_output_tokens = 20;

std::string string_from_java(JNIEnv *env, jstring value) {
    const char *chars = env->GetStringUTFChars(value, nullptr);
    if (!chars) return {};
    std::string result(chars);
    env->ReleaseStringUTFChars(value, chars);
    return result;
}

bool timed_out(void *deadline) {
    return Clock::now() >= *static_cast<const Clock::time_point *>(deadline);
}

std::string select_action(const std::string &file, const std::string &adapter_file,
                          const std::string &prompt, const std::string &grammar) {
    auto deadline = Clock::now() + std::chrono::seconds(8);
    static const bool initialized = [] {
        llama_log_set([](ggml_log_level, const char *, void *) {}, nullptr);
        llama_backend_init();
        return true;
    }();
    (void) initialized;

    auto model_params = llama_model_default_params();
    model_params.n_gpu_layers = 0;
    std::unique_ptr<llama_model, decltype(&llama_model_free)> model(
        llama_model_load_from_file(file.c_str(), model_params), llama_model_free);
    if (!model || timed_out(&deadline)) return {};
    auto *adapter = llama_adapter_lora_init(model.get(), adapter_file.c_str());
    if (!adapter) return {};

    auto context_params = llama_context_default_params();
    context_params.n_ctx = 512;
    context_params.n_batch = 128;
    context_params.n_ubatch = 128;
    context_params.n_threads = 4;
    context_params.n_threads_batch = 4;
    context_params.abort_callback = timed_out;
    context_params.abort_callback_data = &deadline;
    std::unique_ptr<llama_context, decltype(&llama_free)> context(
        llama_init_from_model(model.get(), context_params), llama_free);
    float scale = 1.f;
    if (!context || llama_set_adapters_lora(context.get(), &adapter, 1, &scale) != 0) return {};

    const auto *vocab = llama_model_get_vocab(model.get());
    const auto input = "<|turn>user\n" + prompt + "<turn|>\n<|turn>model\n";
    std::array<llama_token, max_prompt_tokens> tokens{};
    const int count = llama_tokenize(vocab, input.data(), input.size(), tokens.data(), tokens.size(), true, true);
    if (count <= 0 || timed_out(&deadline) || llama_decode(context.get(), llama_batch_get_one(tokens.data(), count))) return {};

    auto *constraint = llama_sampler_init_grammar(vocab, grammar.c_str(), "root");
    if (!constraint) return {};
    std::unique_ptr<llama_sampler, decltype(&llama_sampler_free)> sampler(
        llama_sampler_chain_init(llama_sampler_chain_default_params()), llama_sampler_free);
    llama_sampler_chain_add(sampler.get(), constraint);
    llama_sampler_chain_add(sampler.get(), llama_sampler_init_greedy());

    std::string result;
    for (int step = 0; step < max_output_tokens && !timed_out(&deadline); ++step) {
        auto token = llama_sampler_sample(sampler.get(), context.get(), -1);
        if (llama_vocab_is_eog(vocab, token)) return result;
        std::array<char, 128> piece{};
        const int length = llama_token_to_piece(vocab, token, piece.data(), piece.size(), 0, false);
        if (length <= 0) return {};
        result.append(piece.data(), length);
        if (llama_decode(context.get(), llama_batch_get_one(&token, 1))) return {};
    }
    return {};
}
}  // namespace

extern "C" JNIEXPORT jstring JNICALL
Java_expo_modules_fairbillandroidui_FairBillOrchestratorModule_select(JNIEnv *env, jobject,
        jstring model, jstring adapter, jstring prompt, jstring grammar) {
    try {
        const auto result = select_action(string_from_java(env, model), string_from_java(env, adapter),
                                         string_from_java(env, prompt), string_from_java(env, grammar));
        return result.empty() ? nullptr : env->NewStringUTF(result.c_str());
    } catch (...) {
        return nullptr;
    }
}
