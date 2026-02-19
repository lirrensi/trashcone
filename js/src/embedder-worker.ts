interface EmbedderWorkerParams {
    text: string;
    model: string;
    dtype: string;
}

interface EmbedderWorkerResult {
    success: boolean;
    embedding?: number[];
    error?: string;
}

let pipeline: any = null;
let currentModel: string | null = null;
let currentDtype: string | null = null;

async function getPipeline(model: string, dtype: string): Promise<any> {
    if (pipeline && currentModel === model && currentDtype === dtype) {
        return pipeline;
    }

    try {
        // Dynamic import - will throw if @huggingface/transformers not installed
        const { pipeline: createPipeline, env } = await import("@huggingface/transformers");
        
        // Set cache directory
        env.cacheDir = process.env.HF_CACHE_DIR || `${process.env.HOME || process.env.USERPROFILE}/.cache/huggingface/transformers`;
        
        pipeline = await createPipeline("feature-extraction", model, {
            dtype: dtype as "fp32" | "fp16" | "q8" | "q4" | "q4" | "int8",
            progress_callback: (progress: any) => {
                // Silent progress - could be logged if needed
            },
        });
        
        currentModel = model;
        currentDtype = dtype;
        
        return pipeline;
    } catch (error) {
        throw new Error(`Failed to load transformers: ${(error as Error).message}. Make sure @huggingface/transformers is installed.`);
    }
}

export default async function (params: EmbedderWorkerParams): Promise<EmbedderWorkerResult> {
    const { text, model, dtype } = params;

    try {
        const pipe = await getPipeline(model, dtype);
        
        const output = await pipe(text, { 
            normalize: true, 
            pooling: "cls" 
        });
        
        // Convert to plain array
        const embedding = Array.from(output.tolist()[0]) as number[];
        
        return { success: true, embedding };
    } catch (error) {
        return { 
            success: false, 
            error: (error as Error).message 
        };
    }
}
