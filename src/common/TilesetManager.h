#ifndef TILESETMANAGER_H
#define TILESETMANAGER_H

#include "FileList.h"
#include "gfx/gfxSprite.h"
#include "map.h"

#include "SDL.h"
#include <string>
#include <vector>

class CTileset
{
	public:
		CTileset(const char * szdir);
		~CTileset();

		bool ReadTileTypeFile(char * szFile);
    char * GetName() {
        return szName;
    }

		TileType GetTileType(short iTileCol, short iTileRow);
		void SetTileType(short iTileCol, short iTileRow, TileType type);
		TileType IncrementTileType(short iTileCol, short iTileRow);
		TileType DecrementTileType(short iTileCol, short iTileRow);

		void Draw(SDL_Surface * dstSurface, short iTileSize, SDL_Rect * srcRect, SDL_Rect * dstRect);

    short GetHeight() {
        return iHeight;
    }
    short GetWidth() {
        return iWidth;
    }

		void SaveTileset();

		// Loads the image on first use. The pointer is only valid until the next
		// call, because the least recently used images may be freed.
		SDL_Surface * GetSurface(short iIndex);

	private:
		char szName[256];
		char szTilesetPath[1024];
		char szGfxPack[256];
		std::string sPath;

		gfxSprite sSprites[3];
		bool fLoaded[3] = {false, false, false};
		size_t iImageBytes[3] = {0, 0, 0};
		unsigned long iLastUse[3] = {0, 0, 0};

		static std::vector<CTileset*> alltilesets;
		static size_t iTotalImageBytes;
		static unsigned long iUseCounter;

		void Unload(short iIndex);
		static void FreeOldImages();

		short iWidth, iHeight;
		std::vector<TileType> tiletypes;
};


//it was kinda a bad idea to have skinlist and announcer list based on this, because both are accessed in different ways (skinlist like an vector and announcer list like a list). grrrr
class CTilesetManager : public SimpleDirectoryList
{
    public:
		CTilesetManager();
        virtual ~CTilesetManager();
		void Init(const char * szGfxPack);

		short GetIndexFromName(const char * szName);

		void Draw(SDL_Surface * dstSurface, short iTilesetID, short iTileSize, short iSrcTileCol, short iSrcTileRow, short iDstTileCol, short iDstTileRow);

		void SaveTilesets();

    CTileset * GetClassicTileset() {
        return tClassicTileset;
    }
    short GetClassicTilesetIndex() {
        return iClassicTilesetIndex;
    }

		CTileset * GetTileset(short iID);
		SDL_Rect* GetRect(short size_id, short col, short row);
		SDL_Rect* GetRect(short size_id, size_t idx);

    private:
        std::vector<CTileset*> tilesetlist;
		CTileset* tClassicTileset = nullptr;
		short iClassicTilesetIndex;

		std::vector<SDL_Rect> rects_ingame;
		std::vector<SDL_Rect> rects_preview;
		std::vector<SDL_Rect> rects_thumb;
		size_t max_tileset_cols = 0;

		void InitTilesetRects();
};

#endif // TILESETMANAGER_H
