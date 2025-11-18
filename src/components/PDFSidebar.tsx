import { useState } from "react";
import { FileText, Upload, Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { toast } from "sonner";

interface PDFSidebarProps {
  uploadedPDFs: Array<{ id: string; name: string }>;
  setUploadedPDFs: (pdfs: Array<{ id: string; name: string }>) => void;
}

const PDFSidebar = ({ uploadedPDFs, setUploadedPDFs }: PDFSidebarProps) => {
  const [isUploading, setIsUploading] = useState(false);

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;
    if (!files || files.length === 0) return;

    setIsUploading(true);

    try {
      for (const file of Array.from(files)) {
        if (file.type !== "application/pdf") {
          toast.error(`${file.name} is not a PDF file`);
          continue;
        }

        const formData = new FormData();
        formData.append("file", file);

        const response = await fetch(
          `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/process-pdf`,
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY}`,
            },
            body: formData,
          }
        );

        if (!response.ok) {
          throw new Error(`Failed to process ${file.name}`);
        }

        const data = await response.json();
        
        setUploadedPDFs([
          ...uploadedPDFs,
          { id: data.documentId, name: file.name },
        ]);

        toast.success(`${file.name} processed successfully`);
      }
    } catch (error) {
      console.error("Upload error:", error);
      toast.error("Failed to process PDF");
    } finally {
      setIsUploading(false);
      event.target.value = "";
    }
  };

  const removePDF = (id: string) => {
    setUploadedPDFs(uploadedPDFs.filter((pdf) => pdf.id !== id));
    toast.success("PDF removed");
  };

  return (
    <div className="w-80 border-r border-border bg-sidebar flex flex-col">
      <div className="p-6 border-b border-border">
        <h1 className="text-2xl font-bold mb-2 text-sidebar-foreground">PDF RAG System</h1>
        <p className="text-sm text-muted-foreground">Upload PDFs to chat with your documents</p>
      </div>

      <div className="p-4 border-b border-border">
        <label htmlFor="pdf-upload">
          <Button
            className="w-full"
            disabled={isUploading}
            onClick={() => document.getElementById("pdf-upload")?.click()}
          >
            {isUploading ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Processing...
              </>
            ) : (
              <>
                <Upload className="mr-2 h-4 w-4" />
                Upload PDFs
              </>
            )}
          </Button>
        </label>
        <input
          id="pdf-upload"
          type="file"
          accept=".pdf"
          multiple
          className="hidden"
          onChange={handleFileUpload}
        />
      </div>

      <ScrollArea className="flex-1 p-4">
        {uploadedPDFs.length === 0 ? (
          <div className="text-center text-muted-foreground py-8">
            <FileText className="mx-auto h-12 w-12 mb-3 opacity-50" />
            <p className="text-sm">No PDFs uploaded yet</p>
          </div>
        ) : (
          <div className="space-y-2">
            {uploadedPDFs.map((pdf) => (
              <div
                key={pdf.id}
                className="bg-pdf-item rounded-lg p-3 flex items-start justify-between group hover:bg-secondary transition-colors"
              >
                <div className="flex items-start gap-2 flex-1 min-w-0">
                  <FileText className="h-5 w-5 text-primary flex-shrink-0 mt-0.5" />
                  <span className="text-sm text-foreground truncate">{pdf.name}</span>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-6 w-6 opacity-0 group-hover:opacity-100 transition-opacity"
                  onClick={() => removePDF(pdf.id)}
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
            ))}
          </div>
        )}
      </ScrollArea>
    </div>
  );
};

export default PDFSidebar;
