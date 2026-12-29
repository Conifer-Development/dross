// Each group holds 16 outputs. Each adjacent pair of inputs is repeated
// across four lanes by load32_splat, directly from the quantized row.
// The Blood caller validates the slice lengths before passing pointers.
#include <stdint.h>
#ifdef __wasm__
#include <wasm_simd128.h>
#define TILE 2
typedef v128_t Vec;
static inline Vec multiply(Vec sum, Vec w, Vec x) {
    return wasm_i32x4_add(sum, wasm_i32x4_dot_i16x8(w, x));
}
#endif

void dross_dense(const int16_t *weights, const float *f, const int16_t *x,
                 const float *sizes, float *out, int rows, int inputs, int outputs) {
    for (int g = 0; g < outputs; g += 16) {
        const int16_t *block = weights + g * inputs;
#ifdef __wasm__
        for (int r = 0; r < rows; r += TILE) {
            Vec sums[TILE][4] = {0};
            const int16_t *row[TILE];
            for (int i = 0; i < TILE; i++)
                row[i] = x + (r+i < rows ? r+i : r) * inputs;
            for (int j = 0; j < inputs; j += 2) {
                Vec value[TILE];
                for (int i = 0; i < TILE; i++)
                    value[i] = wasm_v128_load32_splat(row[i] + j);
                for (int k = 0; k < 4; k++) {
                    Vec w = wasm_v128_load(block + j*16 + k*8);
                    for (int i = 0; i < TILE; i++)
                        sums[i][k] = multiply(sums[i][k], w, value[i]);
                }
            }
            for (int i = 0; i < TILE && r+i < rows; i++) {
                Vec size = wasm_f32x4_splat(sizes[r+i]);
                for (int k = 0; k < 4; k++) {
                    int col = g + k*4;
                    Vec steps = wasm_f32x4_mul(size, wasm_v128_load(f + col));
                    Vec value = wasm_f32x4_mul(wasm_f32x4_convert_i32x4(sums[i][k]), steps);
                    wasm_v128_store(out + (r+i)*outputs + col,
                        wasm_f32x4_add(value, wasm_v128_load(f + outputs + col)));
                }
            }
        }
#else
        // Scalar reference for native Blood tests.
        for (int r = 0; r < rows; r++) {
            for (int k = 0; k < 16; k++) {
                int32_t sum = 0;
                for (int j = 0; j < inputs; j += 2) {
                    const int16_t *w = block + j*16 + k*2;
                    sum += x[r*inputs+j]*w[0] + x[r*inputs+j+1]*w[1];
                }
                out[r*outputs+g+k] = sum * (sizes[r]*f[g+k]) + f[outputs+g+k];
            }
        }
#endif
    }
}
