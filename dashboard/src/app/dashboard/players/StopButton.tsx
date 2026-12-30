"use client";

import { useState } from "react";
import { Square } from "lucide-react";
import type { Player } from "@/types/api";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import type { usePlayerControl } from "./usePlayerControl";

interface StopButtonProps {
  player: Player;
  control: ReturnType<typeof usePlayerControl>;
}

export function StopButton({ player, control }: StopButtonProps) {
  const [asking, setAsking] = useState(false);

  return (
    <>
      <Button
        variant="secondary"
        className="text-danger"
        disabled={control.isPending}
        aria-label={`Stop ${player.botName} in ${player.guildName}`}
        onClick={() => setAsking(true)}
      >
        <Square className="size-4" aria-hidden="true" />
        Stop
      </Button>
      <ConfirmDialog
        open={asking}
        title={`Stop the player in ${player.guildName}?`}
        description={`${player.botName} stops the song and clears the queue. It stays in the voice channel.`}
        confirmLabel={control.isPending ? "Stopping" : "Stop"}
        destructive
        busy={control.isPending}
        onConfirm={() =>
          control.mutate(
            { clientId: player.clientId, action: "stop" },
            { onSettled: () => setAsking(false) }
          )
        }
        onCancel={() => setAsking(false)}
      />
    </>
  );
}
