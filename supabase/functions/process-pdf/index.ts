import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    console.log("Processing PDF request");
    
    const formData = await req.formData();
    const file = formData.get("file") as File;

    if (!file) {
      throw new Error("No file provided");
    }

    console.log("File received:", file.name, "Size:", file.size);

    // Extract text from PDF
    const arrayBuffer = await file.arrayBuffer();
    const text = await extractTextFromPDF(arrayBuffer);
    
    console.log("Text extracted, length:", text.length);

    // Split text into chunks
    const chunks = chunkText(text, 1000);
    console.log("Text split into", chunks.length, "chunks");

    // Generate embeddings for each chunk
    const documentId = crypto.randomUUID();
    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    
    if (!LOVABLE_API_KEY) {
      throw new Error("LOVABLE_API_KEY not configured");
    }

    // Generate embeddings
    const embeddings = await Promise.all(
      chunks.map(async (chunk, index) => {
        console.log(`Generating embedding ${index + 1}/${chunks.length}`);
        
        const response = await fetch("https://ai.gateway.lovable.dev/v1/embeddings", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${LOVABLE_API_KEY}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model: "google/text-embedding-004",
            input: chunk,
          }),
        });

        if (!response.ok) {
          const errorText = await response.text();
          console.error("Embedding API error:", response.status, errorText);
          throw new Error(`Failed to generate embedding: ${response.status}`);
        }

        const data = await response.json();
        return {
          id: `${documentId}-${index}`,
          vector: data.data[0].embedding,
          payload: {
            text: chunk,
            documentId,
            chunkIndex: index,
            fileName: file.name,
          },
        };
      })
    );

    // Store in Qdrant
    const QDRANT_URL = Deno.env.get("QDRANT_URL");
    const QDRANT_API_KEY = Deno.env.get("QDRANT_API_KEY");

    if (!QDRANT_URL || !QDRANT_API_KEY) {
      throw new Error("Qdrant credentials not configured");
    }

    const collectionName = "pdf_documents";

    // Create collection if it doesn't exist
    try {
      await fetch(`${QDRANT_URL}/collections/${collectionName}`, {
        method: "GET",
        headers: {
          "api-key": QDRANT_API_KEY,
        },
      });
    } catch {
      console.log("Creating Qdrant collection");
      await fetch(`${QDRANT_URL}/collections/${collectionName}`, {
        method: "PUT",
        headers: {
          "api-key": QDRANT_API_KEY,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          vectors: {
            size: 1536,
            distance: "Cosine",
          },
        }),
      });
    }

    // Upload embeddings to Qdrant
    console.log("Uploading embeddings to Qdrant");
    const qdrantResponse = await fetch(`${QDRANT_URL}/collections/${collectionName}/points`, {
      method: "PUT",
      headers: {
        "api-key": QDRANT_API_KEY,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        points: embeddings,
      }),
    });

    if (!qdrantResponse.ok) {
      const errorText = await qdrantResponse.text();
      console.error("Qdrant error:", qdrantResponse.status, errorText);
      throw new Error("Failed to store embeddings in Qdrant");
    }

    console.log("PDF processed successfully");

    return new Response(
      JSON.stringify({ 
        documentId, 
        chunksProcessed: chunks.length,
        message: "PDF processed successfully" 
      }),
      {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  } catch (error) {
    console.error("Error processing PDF:", error);
    return new Response(
      JSON.stringify({ error: error instanceof Error ? error.message : "Unknown error" }),
      {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  }
});

// Simple PDF text extraction
async function extractTextFromPDF(arrayBuffer: ArrayBuffer): Promise<string> {
  const uint8Array = new Uint8Array(arrayBuffer);
  const decoder = new TextDecoder("utf-8");
  let text = decoder.decode(uint8Array);
  
  // Basic PDF text extraction - remove binary content
  text = text.replace(/[\x00-\x08\x0B-\x0C\x0E-\x1F\x7F-\xFF]/g, " ");
  text = text.replace(/\s+/g, " ");
  text = text.trim();
  
  return text;
}

function chunkText(text: string, chunkSize: number): string[] {
  const chunks: string[] = [];
  const words = text.split(/\s+/);
  let currentChunk: string[] = [];
  let currentLength = 0;

  for (const word of words) {
    if (currentLength + word.length > chunkSize && currentChunk.length > 0) {
      chunks.push(currentChunk.join(" "));
      currentChunk = [word];
      currentLength = word.length;
    } else {
      currentChunk.push(word);
      currentLength += word.length + 1;
    }
  }

  if (currentChunk.length > 0) {
    chunks.push(currentChunk.join(" "));
  }

  return chunks;
}
