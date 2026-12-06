-- #996 (E05, kağıt kayıttan stok düzeltmesi): stok hareketi taranmış belgeye hareket kaydındaki
-- belge kimliğiyle bağlanır; ayrı bağ tablosu yoktur. Sahip kararı 06.12.2026 (#996 yorumu).
-- Belge isteğe bağlıdır: sütun boş olabilir, eski satırlar boş kalır (veri göçü yok).
--
-- Bileşik yabancı anahtar belgenin aynı çalışma alanında olmasını şart koşar
-- (scanned_documents UNIQUE (workspace_id, id), 0011).
-- ON DELETE eylemi yok: belgeler yumuşak silinir (deleted_at, 0070); kalıcı silme yalnız çalışma
-- alanı silme zincirindedir (purge_workspace, 0101) ve orada iki tablo da workspaces'ten CASCADE
-- ile birlikte silinir. NO ACTION denetimi deyim sonunda yapıldığından zincir takılmaz.
--
-- Sütun NULL ve varsayılansız eklenir: tablo yeniden yazılmaz. Kısıt NOT VALID eklenip ayrı
-- doğrulanır; doğrulama yalnız okur.
SET LOCAL ROLE app_owner;

ALTER TABLE stock_movements ADD COLUMN scanned_document_id uuid;

ALTER TABLE stock_movements ADD CONSTRAINT stock_movements_workspace_id_scanned_document_id_fkey
    FOREIGN KEY (workspace_id, scanned_document_id) REFERENCES scanned_documents (workspace_id, id)
    NOT VALID;
ALTER TABLE stock_movements VALIDATE CONSTRAINT stock_movements_workspace_id_scanned_document_id_fkey;

CREATE INDEX stock_movements_scanned_document_idx ON stock_movements (workspace_id, scanned_document_id)
    WHERE scanned_document_id IS NOT NULL;

RESET ROLE;
