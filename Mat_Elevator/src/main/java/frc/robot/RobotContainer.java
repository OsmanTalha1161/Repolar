package frc.robot;

import edu.wpi.first.math.MathUtil;
import edu.wpi.first.math.interpolation.InterpolatingDoubleTreeMap;
import edu.wpi.first.wpilibj2.command.Command;
import edu.wpi.first.wpilibj2.command.Commands;
import edu.wpi.first.wpilibj2.command.button.CommandXboxController;
import edu.wpi.first.wpilibj2.command.button.Trigger;
import frc.robot.Constants.ElevatorConstants;
import frc.robot.Constants.OperatorConstants;
import frc.robot.subsystems.DriveSubsystem;
import frc.robot.subsystems.ElevatorSubsystem;

public class RobotContainer {
  private final DriveSubsystem m_driveSubsystem = new DriveSubsystem();
  private final ElevatorSubsystem m_elevatorSubsystem = new ElevatorSubsystem();

  private final CommandXboxController m_driverController =
      new CommandXboxController(OperatorConstants.kDriverControllerPort);

  private static final double kJoystickDeadband = 0.08;

  private final InterpolatingDoubleTreeMap m_speedScale = new InterpolatingDoubleTreeMap();

  public RobotContainer() {
    m_speedScale.put(ElevatorConstants.kMinHeightM, 1.0);
    m_speedScale.put(ElevatorConstants.kMidHeightM, 0.6);
    m_speedScale.put(ElevatorConstants.kMaxHeightM, 0.3);

    configureBindings();

    m_driveSubsystem.setDefaultCommand(
        Commands.run(
            () -> {
              double forward = -MathUtil.applyDeadband(m_driverController.getLeftY(), kJoystickDeadband);
              double rotation = -MathUtil.applyDeadband(m_driverController.getRightX(), kJoystickDeadband);
              double scale = m_speedScale.get(m_elevatorSubsystem.getHeight());
              m_driveSubsystem.arcadeDrive(forward * scale, rotation * scale);
            },
            m_driveSubsystem));
  }

  private void configureBindings() {
    m_driverController.b().onTrue(
        Commands.runOnce(() -> m_driveSubsystem.resetGyro(), m_driveSubsystem));

    m_driverController.povUp().onTrue(
        Commands.runOnce(() -> m_elevatorSubsystem.setGoal(ElevatorConstants.kMaxHeightM), m_elevatorSubsystem));
    m_driverController.povRight().onTrue(
        Commands.runOnce(() -> m_elevatorSubsystem.setGoal(ElevatorConstants.kMidHeightM), m_elevatorSubsystem));
    m_driverController.povDown().onTrue(
        Commands.runOnce(() -> m_elevatorSubsystem.setGoal(ElevatorConstants.kMinHeightM), m_elevatorSubsystem));

    new Trigger(() -> m_driveSubsystem.getTiltDegrees() > ElevatorConstants.kTiltLimitDeg)
        .debounce(0.1)
        .whileTrue(Commands.run(
            () -> m_elevatorSubsystem.setGoal(ElevatorConstants.kMinHeightM), m_elevatorSubsystem));
  }

  public Command getAutonomousCommand() {
    return null;
  }
}