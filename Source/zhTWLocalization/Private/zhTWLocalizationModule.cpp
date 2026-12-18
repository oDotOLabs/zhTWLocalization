// 外掛必須在 PostConfigInit 階段把自身語系路徑注入 GEditorIni:
// 編輯器語言選單與文字本地化只掃 Editor 路徑 (FPaths::GetEditorLocalizationPaths),
// 而該函式首次呼叫時會把 GEditorIni 的 LocalizationPaths 快取起來, 晚於此階段就來不及了
#include "Modules/ModuleManager.h"
#include "Misc/ConfigCacheIni.h"
#include "Misc/Paths.h"

namespace zhTWLocalization
{
	static const TCHAR* GLocalizationTargets[] = {
		TEXT("Category"),
		TEXT("Editor"),
		TEXT("Engine"),
		TEXT("Keywords"),
		TEXT("PropertyNames"),
		TEXT("ToolTips"),
	};
}

class FzhTWLocalizationModule final : public IModuleInterface
{
public:
	virtual void StartupModule() override
	{
		TArray<FString> LocalizationPaths;
		GConfig->GetArray(TEXT("Internationalization"), TEXT("LocalizationPaths"), LocalizationPaths, GEditorIni);

		const FString PluginLocalizationDir = FPaths::ConvertRelativePathToFull(
			FPaths::Combine(FPaths::ProjectPluginsDir(), TEXT("zhTWLocalization/Content/Localization")));

		for (const TCHAR* Target : zhTWLocalization::GLocalizationTargets)
		{
			LocalizationPaths.AddUnique(FPaths::ConvertRelativePathToFull(FPaths::Combine(PluginLocalizationDir, Target)));
		}

		// 只改記憶體中的設定, 不寫回任何 ini 檔
		GConfig->SetArray(TEXT("Internationalization"), TEXT("LocalizationPaths"), LocalizationPaths, GEditorIni);
	}
};

IMPLEMENT_MODULE(FzhTWLocalizationModule, zhTWLocalization)
