import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useState } from "react";
import { useCreateClient } from "@/lib/queries";
import { useAuth, useCanViewFinance } from "@/lib/auth";
import { Loader2, IndianRupee, User, Mail, Phone, Receipt, Info, FileUp, X, FileText } from "lucide-react";
import { useToast } from "@/hooks/use-toast";

const INDUSTRIES = [
  "Technology",
  "Finance",
  "Healthcare",
  "Retail",
  "Manufacturing",
  "Media",
  "Consulting",
  "Real Estate",
  "Education",
  "SaaS",
  "Logistics",
  "Other"
];

const STAGES = ["Hot", "Warm", "Cold", "Hold", "Dropped"];

interface CreateClientModalProps {
  /** Called with the new client's stage so the list can switch to the tab it landed in */
  onCreated?: (stage: string) => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function CreateClientModal({ open, onOpenChange, onCreated }: CreateClientModalProps) {
  const canViewFinance = useCanViewFinance();
  const [name, setName] = useState("");
  const [industry, setIndustry] = useState("");
  const [stage, setStage] = useState("Warm");
  const [revenue, setRevenue] = useState("");
  const [contactName, setContactName] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [notes, setNotes] = useState("");
  const [proposalFile, setProposalFile] = useState<File | null>(null);
  const [isUploading, setIsUploading] = useState(false);

  const { mutate: createClient, isPending } = useCreateClient();
  const { user } = useAuth();
  const { toast } = useToast();

  const resetForm = () => {
    setName("");
    setIndustry("");
    setStage("Warm");
    setRevenue("");
    setContactName("");
    setContactEmail("");
    setContactPhone("");
    setNotes("");
    setProposalFile(null);
  };

  const handleSubmit = async () => {
    if (!name.trim() || !industry || !user?.id) {
      return;
    }

    setIsUploading(true);
    let proposalUrl: string | null = null;
    let proposalFileName: string | null = null;

    try {
      // Upload proposal file to local file storage if provided
      if (proposalFile) {
        const formData = new FormData();
        formData.append('file', proposalFile);
        formData.append('bucket', 'proposals');

        const uploadResponse = await fetch('/api/upload', {
          method: 'POST',
          body: formData,
          credentials: 'include',
        });

        if (!uploadResponse.ok) {
          throw new Error('Failed to upload proposal');
        }

        const { publicUrl, fileName } = await uploadResponse.json();
        proposalUrl = publicUrl;
        proposalFileName = fileName;
      }

      const revenueValue = parseFloat(revenue.replace(/[^0-9.]/g, '')) || 0;

      createClient({
        name: name.trim(),
        industry,
        stage,
        ownerId: user.id,
        averageProgress: "0",
        expectedRevenue: revenueValue.toString(),
        revenueTotal: "0",
        notes: notes.trim() || null,
        proposalFileName: proposalFileName,
        proposalFileData: proposalUrl,
        contactName: contactName.trim() || null,
        contactEmail: contactEmail.trim() || null,
        contactPhone: contactPhone.trim() || null,
      }, {
        onSuccess: () => {
          toast({
            title: "Client created",
            description: "New client has been added successfully."
          });
          resetForm();
          onOpenChange(false);
          onCreated?.(stage);
        }
      });
    } catch (error: any) {
      console.error('Upload error:', error);
      toast({
        title: "Upload Failed",
        description: error.message || "Failed to upload proposal",
        variant: "destructive"
      });
    } finally {
      setIsUploading(false);
    }
  };

  const isValid = name.trim() && industry;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="macos-panel border-none sm:max-w-[650px] p-0 sm:p-0 gap-0 flex flex-col overflow-hidden max-h-[90dvh]">
        <div className="p-4 sm:p-6 border-b border-black/5 dark:border-white/10 bg-white/50 dark:bg-white/[0.08]">
          <DialogHeader>
            <DialogTitle className="text-xl">Add New Client</DialogTitle>
            <DialogDescription>Create a new client to manage their projects and invoices.</DialogDescription>
          </DialogHeader>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="p-4 sm:p-6 space-y-6 bg-white/30 dark:bg-white/[0.05]">
            <div className="space-y-2">
              <Label htmlFor="client-name">Company Name *</Label>
              <Input
                id="client-name"
                data-testid="input-client-name"
                placeholder="e.g., Acme Corporation"
                className="macos-input"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>

            <div className="p-4 rounded-xl border border-blue-200 dark:border-blue-500/40 bg-blue-50/50 dark:bg-blue-500/20 space-y-4">
              <Label className="flex items-center gap-2 text-blue-700 dark:text-blue-300 font-medium">
                <User className="h-4 w-4" />
                Client Contact Details
              </Label>

              <div className="space-y-2">
                <Label htmlFor="contact-name">Contact Name</Label>
                <Input
                  id="contact-name"
                  data-testid="input-contact-name"
                  placeholder="e.g., John Smith"
                  className="macos-input"
                  value={contactName}
                  onChange={(e) => setContactName(e.target.value)}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="contact-email" className="flex items-center gap-1">
                    <Mail className="h-3 w-3" />
                    Email
                  </Label>
                  <Input
                    id="contact-email"
                    data-testid="input-contact-email"
                    type="email"
                    placeholder="john@acme.com"
                    className="macos-input"
                    value={contactEmail}
                    onChange={(e) => setContactEmail(e.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="contact-phone" className="flex items-center gap-1">
                    <Phone className="h-3 w-3" />
                    Phone
                  </Label>
                  <Input
                    id="contact-phone"
                    data-testid="input-contact-phone"
                    type="tel"
                    placeholder="+91 98765 43210"
                    className="macos-input"
                    value={contactPhone}
                    onChange={(e) => setContactPhone(e.target.value)}
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Industry *</Label>
                <Select value={industry} onValueChange={setIndustry}>
                  <SelectTrigger className="macos-input" data-testid="select-industry">
                    <SelectValue placeholder="Select industry" />
                  </SelectTrigger>
                  <SelectContent>
                    {INDUSTRIES.map(ind => (
                      <SelectItem key={ind} value={ind}>{ind}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label>Stage</Label>
                <Select value={stage} onValueChange={setStage}>
                  <SelectTrigger className="macos-input" data-testid="select-stage">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {STAGES.map(s => (
                      <SelectItem key={s} value={s}>{s}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {canViewFinance && (
            <div className="space-y-2">
              <Label htmlFor="revenue" className="flex items-center gap-2">
                <IndianRupee className="h-4 w-4 text-green-600 dark:text-green-300" />
                Expected Revenue
              </Label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">₹</span>
                <Input
                  id="revenue"
                  data-testid="input-revenue"
                  placeholder="0.00"
                  className="macos-input pl-8"
                  value={revenue}
                  onChange={(e) => setRevenue(e.target.value)}
                  type="text"
                  inputMode="decimal"
                />
              </div>
            </div>
            )}

            <div className="space-y-2">
              <Label htmlFor="notes">Additional Notes</Label>
              <Textarea
                id="notes"
                data-testid="input-notes"
                placeholder="Add any notes about this client or project..."
                className="macos-input min-h-[60px] resize-none"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>

            <div className="p-4 rounded-xl border border-purple-200 dark:border-purple-500/40 bg-purple-50/50 dark:bg-purple-500/20 space-y-4">
              <Label className="flex items-center gap-2 text-purple-700 dark:text-purple-300 font-medium">
                <FileUp className="h-4 w-4" />
                Proposal Document
              </Label>

              {proposalFile ? (
                <div className="flex items-center gap-4 p-4 rounded-lg bg-white/60 dark:bg-white/[0.08] border border-purple-100 dark:border-purple-500/40">
                  <FileText className="h-5 w-5 text-purple-600 dark:text-purple-300" />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate">{proposalFile.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {(proposalFile.size / 1024).toFixed(1)} KB
                    </p>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 text-destructive hover:bg-destructive/10"
                    onClick={() => setProposalFile(null)}
                    type="button"
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              ) : (
                <div className="relative">
                  <Input
                    id="proposal-file"
                    type="file"
                    data-testid="input-proposal-file"
                    className="macos-input cursor-pointer"
                    accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        if (file.size > 5 * 1024 * 1024) {
                          toast({
                            title: "File too large",
                            description: "Maximum file size is 5MB",
                            variant: "destructive"
                          });
                          return;
                        }
                        setProposalFile(file);
                      }
                    }}
                  />
                </div>
              )}
              <p className="text-xs text-purple-600 dark:text-purple-300">
                Upload a proposal, quote, or contract document (PDF, DOC, XLS, PPT - max 5MB)
              </p>
            </div>

            <div className="p-4 rounded-xl border border-amber-200 dark:border-amber-500/40 bg-amber-50/50 dark:bg-amber-500/20 space-y-2">
              <div className="flex items-center gap-2">
                <Receipt className="h-4 w-4 text-amber-600 dark:text-amber-300" />
                <Label className="text-amber-700 dark:text-amber-300 font-medium">Invoices & Documents</Label>
              </div>
              <div className="flex items-start gap-2 text-sm text-amber-700 dark:text-amber-300">
                <Info className="h-4 w-4 mt-1 flex-shrink-0" />
                <p>After creating this client, you can add invoices and documents by clicking on the client and going to the <strong>Invoices</strong> tab. Each invoice will track your revenue collection against the expected amount.</p>
              </div>
            </div>
          </div>
        </div>

        <DialogFooter className="p-4 sm:p-6 border-t border-black/5 dark:border-white/10 bg-white/50 dark:bg-white/[0.08]">
          <Button
            variant="ghost"
            onClick={() => {
              resetForm();
              onOpenChange(false);
            }}
            data-testid="button-cancel-client"
          >
            Cancel
          </Button>
          <Button
            onClick={handleSubmit}
            disabled={!isValid || isPending || isUploading}
            className="bg-primary hover:bg-primary/90 text-white dark:text-primary-foreground shadow-lg shadow-primary/20"
            data-testid="button-create-client"
          >
            {(isPending || isUploading) ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                {isUploading ? "Uploading..." : "Creating..."}
              </>
            ) : (
              "Create Client"
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
