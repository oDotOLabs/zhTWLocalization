using UnrealBuildTool;

public class zhTWLocalization : ModuleRules
{
	public zhTWLocalization(ReadOnlyTargetRules Target) : base(Target)
	{
		PCHUsage = PCHUsageMode.UseExplicitOrSharedPCHs;

		PrivateDependencyModuleNames.AddRange(new string[] {
			"Core",
		});
	}
}
