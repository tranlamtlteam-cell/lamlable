import { useEffect, useState } from "react";
import { MapPin, Trash2, Check, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  getSavedAddresses,
  removeAddress,
  renameAddress,
  type SavedAddress,
} from "@/lib/address-book";

interface AddressBookPickerProps {
  /** Called when the user picks a saved address — should auto-fill the form. */
  onPick: (a: SavedAddress) => void;
}

export function AddressBookPicker({ onPick }: AddressBookPickerProps) {
  const [open, setOpen] = useState(false);
  const [list, setList] = useState<SavedAddress[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editLabel, setEditLabel] = useState("");

  // Refresh whenever the dialog opens so newly-saved entries appear.
  useEffect(() => {
    if (open) setList(getSavedAddresses());
  }, [open]);

  // Also refresh on mount so the trigger button can hide itself when empty.
  useEffect(() => {
    setList(getSavedAddresses());
  }, []);

  if (list.length === 0) return null;

  const handleRemove = (id: string) => {
    removeAddress(id);
    setList(getSavedAddresses());
  };

  const handleSaveLabel = (id: string) => {
    if (editLabel.trim()) renameAddress(id, editLabel.trim());
    setEditingId(null);
    setEditLabel("");
    setList(getSavedAddresses());
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm" className="w-full">
          <MapPin className="w-4 h-4 mr-1" />
          Chọn từ địa chỉ đã lưu ({list.length})
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Địa chỉ đã lưu</DialogTitle>
        </DialogHeader>
        <div className="space-y-2 max-h-[60vh] overflow-y-auto">
          {list.map((a) => (
            <div
              key={a.id}
              className="border rounded-lg p-3 hover:border-primary transition-colors"
            >
              <div className="flex items-start justify-between gap-2 mb-1">
                {editingId === a.id ? (
                  <div className="flex-1 flex gap-1">
                    <Input
                      value={editLabel}
                      onChange={(e) => setEditLabel(e.target.value)}
                      placeholder="Nhãn (Nhà, Công ty…)"
                      className="h-8 text-sm"
                      autoFocus
                    />
                    <Button size="sm" className="h-8 px-2" onClick={() => handleSaveLabel(a.id)}>
                      <Check className="w-4 h-4" />
                    </Button>
                  </div>
                ) : (
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-sm flex items-center gap-1 truncate">
                      <MapPin className="w-3.5 h-3.5 text-primary shrink-0" />
                      {a.label || a.name || "Địa chỉ"}
                    </p>
                  </div>
                )}
                <div className="flex gap-1 shrink-0">
                  <button
                    onClick={() => {
                      setEditingId(a.id);
                      setEditLabel(a.label || a.name || "");
                    }}
                    className="p-1 rounded hover:bg-muted text-muted-foreground"
                    aria-label="Đổi tên"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => handleRemove(a.id)}
                    className="p-1 rounded hover:bg-destructive/10 text-destructive"
                    aria-label="Xóa"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              <p className="text-xs text-muted-foreground line-clamp-2">{a.address}</p>
              {a.addressNote && (
                <p className="text-xs text-muted-foreground mt-0.5">📝 {a.addressNote}</p>
              )}
              <div className="text-xs text-muted-foreground mt-0.5">
                {a.name} · {a.phone}
              </div>
              <Button
                type="button"
                size="sm"
                className="w-full mt-2 h-8"
                onClick={() => {
                  onPick(a);
                  setOpen(false);
                }}
              >
                Dùng địa chỉ này
              </Button>
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
