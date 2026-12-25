// The inner loop of the instrument model. src/convolve.ts has the same loop in
// JavaScript. After an edit run npm run kernel, which writes the compiled bytes
// into src/convolve.generated.ts.
#![no_std]
use core::arch::wasm32::*;

#[panic_handler]
fn panic(_: &core::panic::PanicInfo) -> ! {
    unreachable()
}

// output = bias + weights x inputs, 16 outputs at a time. Weights are stored
// as [block of 16 outputs][input][16]. Only `count` inputs take part. `at` says
// where the weights of each one start inside a block. A block is `size` floats.
#[no_mangle]
unsafe extern "C" fn convolve(
    mut weights: *const f32,
    size: usize,
    value: *const f32,
    at: *const u32,
    count: usize,
    bias: *const f32,
    output: *mut f32,
    outputs: usize,
) {
    let mut i = 0;
    while i < outputs {
        let b = bias.add(i);
        let mut a = [0, 4, 8, 12].map(|k| v128_load(b.add(k).cast()));
        for k in 0..count {
            let w = weights.add(*at.add(k) as usize);
            let x = v128_load32_splat(value.add(k).cast());
            for (n, sum) in a.iter_mut().enumerate() {
                *sum = f32x4_add(*sum, f32x4_mul(v128_load(w.add(4 * n).cast()), x));
            }
        }
        for (n, sum) in a.into_iter().enumerate() {
            v128_store(output.add(i + 4 * n).cast(), sum);
        }
        weights = weights.add(size);
        i += 16;
    }
}
