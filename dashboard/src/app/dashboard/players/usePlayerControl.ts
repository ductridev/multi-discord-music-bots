import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/lib/api";
import type { Player, PlayerControlBody } from "@/types/api";

export function usePlayerControl({ guildId, guildName, clientId }: Player) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (body: PlayerControlBody) => api.controlPlayer(guildId, body),
    onSuccess: async (updated) => {
      // A poll that started before the change would put the old values back.
      await queryClient.cancelQueries({ queryKey: ["players"] });
      // There is no player in the answer to "stop", the refetch below brings it back as idle.
      if (!updated) return;
      queryClient.setQueryData<Player[]>(["players"], (players) =>
        players?.map((player) =>
          player.guildId === guildId && player.clientId === clientId ? updated : player
        )
      );
    },
    onError: (error, { action }) => {
      toast.error(
        action === "volume"
          ? `Could not change the volume in ${guildName}`
          : `Could not ${action} the player in ${guildName}`,
        { description: error.message }
      );
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ["players"] });
    },
  });
}
