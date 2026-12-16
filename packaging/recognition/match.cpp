#include <algorithm>
#include "whisper.h"
#include <emscripten.h>

EM_JS(void, emit, (double t0, double t1, const char* text, float p), {
  Module.tokens.push([t0,t1,UTF8ToString(text),p]);
});

extern "C" EMSCRIPTEN_KEEPALIVE int transcribe(void* model, int bytes, float* audio, int samples){
    auto cp = whisper_context_default_params();
    cp.use_gpu = false;
    auto ctx = whisper_init_from_buffer_with_params(model, bytes, cp);
    if (!ctx) return 1;
    auto params = whisper_full_default_params(WHISPER_SAMPLING_GREEDY);
    params.print_progress = params.print_realtime = params.print_timestamps = false;
    params.language = "en";
    params.n_threads = 1;
    params.no_context = true;
    params.token_timestamps = true;
    params.greedy.best_of = 1;
    params.temperature_inc = 0;
    params.audio_ctx = std::min(1500, samples/320+75);
    int rc = whisper_full(ctx, params, audio, samples);
    if (!rc) {
        for(int i=0; i<whisper_full_n_segments(ctx); ++i){
            for(int j=0; j<whisper_full_n_tokens(ctx, i); ++j){
                auto token = whisper_full_get_token_data(ctx, i, j);
                if (token.id < whisper_token_eot(ctx))
                    emit(token.t0/100., token.t1/100., whisper_full_get_token_text(ctx, i, j), token.p);
            }
        }
    }
    whisper_free(ctx);
    return rc;
}
