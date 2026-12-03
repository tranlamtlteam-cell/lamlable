-- ============================================================================
-- Migration 0012: Product Showcase Media (Multi-video, Roles, Posters, Flags)
-- ============================================================================

ALTER TABLE product_images ADD COLUMN media_type TEXT NOT NULL DEFAULT 'image'; -- 'image' | 'video'
ALTER TABLE product_images ADD COLUMN media_role TEXT NOT NULL DEFAULT 'gallery'; -- 'gallery' | 'intro_video' | 'operation_video'
ALTER TABLE product_images ADD COLUMN poster_url TEXT;
ALTER TABLE product_images ADD COLUMN is_visible INTEGER NOT NULL DEFAULT 1;
ALTER TABLE product_images ADD COLUMN is_primary INTEGER NOT NULL DEFAULT 0;

ALTER TABLE products ADD COLUMN product_code TEXT;
ALTER TABLE products ADD COLUMN auto_slide_images INTEGER NOT NULL DEFAULT 1;
ALTER TABLE products ADD COLUMN autoplay_video INTEGER NOT NULL DEFAULT 1;
ALTER TABLE products ADD COLUMN show_in_gallery INTEGER NOT NULL DEFAULT 1;

ALTER TABLE banners ADD COLUMN video_url TEXT;
